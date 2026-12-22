const pool = require('../config/db');

const VALID_CATEGORIES = ['Wallet', 'Meal Plan', 'Payment', 'Order', 'Other'];
const VALID_STATUSES = ['open', 'in_progress', 'resolved'];
const MAX_IMAGE_DATA_LENGTH = 3 * 1024 * 1024; // ~2.2 MB binary in base64 data URL

function isValidImageData(data) {
  if (!data) return true;
  if (typeof data !== 'string') return false;
  if (data.length > MAX_IMAGE_DATA_LENGTH) return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data);
}

function makeTicketNumber(id) {
  const year = new Date().getFullYear();
  return `TK${year}-${String(id).padStart(4, '0')}`;
}

exports.createTicket = async (req, res) => {
  const userId = req.user.id;
  const category = String(req.body.category || '').trim();
  const subject = String(req.body.subject || '').trim();
  const referenceId = req.body.reference_id ? String(req.body.reference_id).trim().slice(0, 80) : null;
  const message = String(req.body.message || req.body.description || '').trim();
  const imageData = req.body.image_data ? String(req.body.image_data).trim() : null;

  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Please select a valid issue category' });
  }
  if (!subject || subject.length < 3 || subject.length > 160) {
    return res.status(400).json({ message: 'Subject must be between 3 and 160 characters' });
  }
  if (!message && !imageData) {
    return res.status(400).json({ message: 'Please add a description or attach a photo/screenshot' });
  }
  if (!isValidImageData(imageData)) {
    return res.status(400).json({ message: 'Invalid image. Upload a JPG, PNG, or WebP under 2 MB.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tempNo = `TK-TMP-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const ticketRes = await client.query(
      `INSERT INTO support_tickets (ticket_number, user_id, category, subject, reference_id, status)
       VALUES ($1, $2, $3, $4, $5, 'open')
       RETURNING *`,
      [tempNo, userId, category, subject, referenceId]
    );
    const ticket = ticketRes.rows[0];
    const finalNo = makeTicketNumber(ticket.id);
    const updatedRes = await client.query(
      `UPDATE support_tickets SET ticket_number = $1 WHERE id = $2 RETURNING *`,
      [finalNo, ticket.id]
    );

    const msgRes = await client.query(
      `INSERT INTO support_ticket_messages (ticket_id, sender_id, sender_role, message, image_data)
       VALUES ($1, $2, 'customer', $3, $4)
       RETURNING *`,
      [ticket.id, userId, message || null, imageData]
    );

    await client.query('COMMIT');
    res.status(201).json({ ticket: updatedRes.rows[0], messages: [msgRes.rows[0]] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('createTicket error:', err.message);
    res.status(500).json({ message: 'Could not create support ticket' });
  } finally {
    client.release();
  }
};

exports.getMyTickets = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.*,
              (SELECT COUNT(*)::int FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS message_count,
              (SELECT m.message FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT m.sender_role FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender_role,
              (SELECT (m.image_data IS NOT NULL) FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_has_image
       FROM support_tickets t
       WHERE t.user_id = $1
       ORDER BY t.updated_at DESC, t.id DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getMyTickets error:', err.message);
    res.status(500).json({ message: 'Could not load your tickets' });
  }
};

exports.getAllTickets = async (req, res) => {
  const { status, category, search } = req.query;
  const conditions = [];
  const params = [];

  if (status && status !== 'all' && VALID_STATUSES.includes(status)) {
    params.push(status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (category && category !== 'all' && VALID_CATEGORIES.includes(category)) {
    params.push(category);
    conditions.push(`t.category = $${params.length}`);
  }
  if (search && String(search).trim()) {
    params.push(`%${String(search).trim()}%`);
    const p = `$${params.length}`;
    conditions.push(`(t.ticket_number ILIKE ${p} OR t.subject ILIKE ${p} OR COALESCE(t.reference_id, '') ILIKE ${p} OR u.name ILIKE ${p} OR u.email ILIKE ${p})`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT t.*,
              u.name AS customer_name,
              u.email AS customer_email,
              u.phone AS customer_phone,
              (SELECT COUNT(*)::int FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS message_count,
              (SELECT m.message FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT m.sender_role FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender_role,
              (SELECT (m.image_data IS NOT NULL) FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_has_image
       FROM support_tickets t
       JOIN users u ON u.id = t.user_id
       ${where}
       ORDER BY t.updated_at DESC, t.id DESC
       LIMIT 300`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getAllTickets error:', err.message);
    res.status(500).json({ message: 'Could not load support tickets' });
  }
};

exports.getTicketDetails = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid ticket ID' });
  }
  const isAdmin = req.user.role === 'admin';
  try {
    const ticketRes = await pool.query(
      `SELECT t.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
       FROM support_tickets t
       JOIN users u ON u.id = t.user_id
       WHERE t.id = $1 ${isAdmin ? '' : 'AND t.user_id = $2'}`,
      isAdmin ? [id] : [id, req.user.id]
    );
    if (ticketRes.rows.length === 0) {
      return res.status(404).json({ message: 'Ticket not found' });
    }
    const messagesRes = await pool.query(
      `SELECT m.*, u.name AS sender_name
       FROM support_ticket_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.ticket_id = $1
       ORDER BY m.created_at ASC, m.id ASC`,
      [id]
    );
    res.json({ ticket: ticketRes.rows[0], messages: messagesRes.rows });
  } catch (err) {
    console.error('getTicketDetails error:', err.message);
    res.status(500).json({ message: 'Could not load ticket conversation' });
  }
};

exports.addMessage = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid ticket ID' });
  }
  const isAdmin = req.user.role === 'admin';
  const message = String(req.body.message || '').trim();
  const imageData = req.body.image_data ? String(req.body.image_data).trim() : null;

  if (!message && !imageData) {
    return res.status(400).json({ message: 'Enter a message or attach a photo/screenshot' });
  }
  if (!isValidImageData(imageData)) {
    return res.status(400).json({ message: 'Invalid image. Upload a JPG, PNG, or WebP under 2 MB.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ticketRes = await client.query(
      `SELECT * FROM support_tickets WHERE id = $1 ${isAdmin ? '' : 'AND user_id = $2'}`,
      isAdmin ? [id] : [id, req.user.id]
    );
    if (ticketRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Ticket not found' });
    }
    const ticket = ticketRes.rows[0];
    const senderRole = isAdmin ? 'admin' : 'customer';

    const msgRes = await client.query(
      `INSERT INTO support_ticket_messages (ticket_id, sender_id, sender_role, message, image_data)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [id, req.user.id, senderRole, message || null, imageData]
    );

    // Auto-reopen when employee replies on a resolved ticket; auto-move to in_progress on first admin reply
    let nextStatus = ticket.status;
    let resolvedAt = ticket.resolved_at;
    if (!isAdmin && ticket.status === 'resolved') {
      nextStatus = 'open';
      resolvedAt = null;
    } else if (isAdmin && ticket.status === 'open') {
      nextStatus = 'in_progress';
    }

    const updatedTicketRes = await client.query(
      `UPDATE support_tickets
       SET status = $1, resolved_at = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [nextStatus, resolvedAt, id]
    );

    await client.query('COMMIT');
    res.status(201).json({
      ticket: updatedTicketRes.rows[0],
      message: { ...msgRes.rows[0], sender_name: req.user.name || (isAdmin ? 'Admin' : 'You') },
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('addMessage error:', err.message);
    res.status(500).json({ message: 'Could not send message' });
  } finally {
    client.release();
  }
};

exports.updateTicketStatus = async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '').trim();
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'Invalid ticket ID' });
  }
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }
  try {
    const resolvedAt = status === 'resolved' ? new Date() : null;
    const result = await pool.query(
      `UPDATE support_tickets
       SET status = $1, resolved_at = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status, resolvedAt, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Ticket not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateTicketStatus error:', err.message);
    res.status(500).json({ message: 'Could not update ticket status' });
  }
};
