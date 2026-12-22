import React, { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import API from '../api';
import AdminShell from '../components/AdminShell';
import { compressImageFile } from '../utils/compressImage';

const STATUS_META = {
  open: { label: 'Open', bg: '#fff3e0', color: '#e65100', border: '#ffcc80' },
  in_progress: { label: 'In Progress', bg: '#e3f2fd', color: '#1565c0', border: '#90caf9' },
  resolved: { label: 'Resolved', bg: '#e8f5e9', color: '#2e7d32', border: '#a5d6a7' },
};

const fmtTime = (d) =>
  new Date(d).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });

export default function AdminTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState('');

  const fileRef = useRef(null);
  const endRef = useRef(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (categoryFilter !== 'all') params.category = categoryFilter;
      if (search.trim()) params.search = search.trim();
      const res = await API.get('/tickets', { params });
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error('Could not load support tickets');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const openTicket = async (t) => {
    setSelected(t);
    setMessages([]);
    setReplyText('');
    setReplyImage('');
    setChatLoading(true);
    try {
      const res = await API.get(`/tickets/${t.id}`);
      setSelected(res.data.ticket);
      setMessages(res.data.messages || []);
    } catch {
      toast.error('Could not load conversation');
    } finally {
      setChatLoading(false);
    }
  };

  const handleAttach = async (file) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setReplyImage(compressed);
    } catch (err) {
      toast.error(err.message || 'Could not attach image');
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!selected || (!replyText.trim() && !replyImage)) return;
    setSending(true);
    try {
      const res = await API.post(`/tickets/${selected.id}/messages`, {
        message: replyText.trim(),
        image_data: replyImage || null,
      });
      setSelected((prev) => ({ ...prev, ...res.data.ticket }));
      setMessages((prev) => [...prev, res.data.message]);
      setReplyText('');
      setReplyImage('');
      if (fileRef.current) fileRef.current.value = '';
      loadTickets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send reply');
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (!selected) return;
    setUpdatingStatus(true);
    try {
      const res = await API.patch(`/tickets/${selected.id}/status`, { status: newStatus });
      setSelected((prev) => ({ ...prev, ...res.data }));
      setTickets((prev) => prev.map((t) => (t.id === selected.id ? { ...t, status: res.data.status } : t)));
      toast.success(`Marked as ${STATUS_META[newStatus]?.label || newStatus}`);
    } catch {
      toast.error('Could not update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const counts = {
    open: tickets.filter((t) => t.status === 'open').length,
    in_progress: tickets.filter((t) => t.status === 'in_progress').length,
    resolved: tickets.filter((t) => t.status === 'resolved').length,
  };

  const badge = (status) => {
    const m = STATUS_META[status] || STATUS_META.open;
    return (
      <span style={{ ...s.badge, background: m.bg, color: m.color, borderColor: m.border }}>
        {m.label}
      </span>
    );
  };

  return (
    <AdminShell title="Support Tickets">
      <div style={s.statsRow}>
        <div style={s.statCard}>
          <span style={s.statLabel}>Showing</span>
          <span style={s.statVal}>{tickets.length}</span>
        </div>
        <div style={{ ...s.statCard, borderTopColor: '#e65100' }}>
          <span style={s.statLabel}>Open</span>
          <span style={{ ...s.statVal, color: '#e65100' }}>{counts.open}</span>
        </div>
        <div style={{ ...s.statCard, borderTopColor: '#1565c0' }}>
          <span style={s.statLabel}>In Progress</span>
          <span style={{ ...s.statVal, color: '#1565c0' }}>{counts.in_progress}</span>
        </div>
        <div style={{ ...s.statCard, borderTopColor: '#2e7d32' }}>
          <span style={s.statLabel}>Resolved</span>
          <span style={{ ...s.statVal, color: '#2e7d32' }}>{counts.resolved}</span>
        </div>
      </div>

      <div style={s.inboxGrid}>
        {/* Left List Pane */}
        <div style={s.listPane}>
          <div style={s.filters}>
            <input
              style={s.searchInput}
              placeholder="Search ticket, name, email or ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: 'flex', gap: '8px' }}>
              <select style={s.select} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Status</option>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
              <select style={s.select} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="all">All Categories</option>
                <option value="Wallet">Wallet</option>
                <option value="Meal Plan">Meal Plan</option>
                <option value="Payment">Payment</option>
                <option value="Order">Order</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div style={s.ticketList}>
            {loading ? (
              <div style={s.empty}>Loading tickets...</div>
            ) : tickets.length === 0 ? (
              <div style={s.empty}>No support tickets found.</div>
            ) : (
              tickets.map((t) => {
                const active = selected?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    style={active ? s.listItemActive : s.listItem}
                    onClick={() => openTicket(t)}
                  >
                    <div style={s.rowBetween}>
                      <span style={s.tNo}>{t.ticket_number}</span>
                      {badge(t.status)}
                    </div>
                    <div style={s.tSubject}>{t.subject}</div>
                    <div style={s.tMeta}>
                      <strong>{t.customer_name}</strong> · {t.category}
                    </div>
                    <div style={s.tPreview}>
                      {t.last_has_image ? '📷 Photo · ' : ''}
                      {t.last_message || 'Screenshot attached'}
                    </div>
                    <div style={s.tTime}>{fmtTime(t.updated_at)}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Chat Pane */}
        <div style={s.chatPane}>
          {!selected ? (
            <div style={s.chatEmpty}>
              <div style={{ fontSize: '42px', marginBottom: '10px' }}>💬</div>
              <p style={{ margin: 0, fontWeight: '700', color: '#0b2d33', fontSize: '16px' }}>
                Select a ticket to view the conversation
              </p>
              <p style={{ margin: '6px 0 0', color: '#537178', fontSize: '13.5px' }}>
                Review attached screenshots, reply in chat, and update ticket status.
              </p>
            </div>
          ) : (
            <>
              <div style={s.chatTop}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={s.tNo}>{selected.ticket_number}</span>
                    <span style={s.catChip}>{selected.category}</span>
                    {selected.reference_id && (
                      <span style={s.refChip}>Ref: {selected.reference_id}</span>
                    )}
                  </div>
                  <h2 style={s.chatTitle}>{selected.subject}</h2>
                  <div style={{ fontSize: '12.5px', color: '#537178' }}>
                    <strong>{selected.customer_name}</strong>
                    {selected.customer_email ? ` · ${selected.customer_email}` : ''}
                    {selected.customer_phone ? ` · ${selected.customer_phone}` : ''}
                  </div>
                </div>
                <select
                  style={s.statusSelect}
                  value={selected.status}
                  disabled={updatingStatus}
                  onChange={(e) => handleStatusChange(e.target.value)}
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div style={s.chatBody}>
                {chatLoading ? (
                  <div style={s.empty}>Loading messages...</div>
                ) : (
                  messages.map((m) => {
                    const isAdmin = m.sender_role === 'admin';
                    return (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: isAdmin ? 'flex-end' : 'flex-start',
                          marginBottom: '12px',
                        }}
                      >
                        <div style={isAdmin ? s.bubbleAdmin : s.bubbleUser}>
                          <div style={isAdmin ? s.senderAdmin : s.senderUser}>
                            {isAdmin ? (m.sender_name || 'Admin') : (selected.customer_name || 'Employee')}
                          </div>
                          {m.image_data && (
                            <img
                              src={m.image_data}
                              alt="Attachment"
                              style={s.msgImg}
                              onClick={() => setLightboxSrc(m.image_data)}
                            />
                          )}
                          {m.message && <div style={s.msgText}>{m.message}</div>}
                          <div style={isAdmin ? s.timeAdmin : s.timeUser}>{fmtTime(m.created_at)}</div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {replyImage && (
                <div style={s.replyPreviewBar}>
                  <img src={replyImage} alt="Preview" style={s.replyThumb} />
                  <span style={{ flex: 1, fontSize: '12.5px', fontWeight: '600', color: '#154d55' }}>
                    Screenshot attached
                  </span>
                  <button
                    type="button"
                    style={s.removeSmall}
                    onClick={() => {
                      setReplyImage('');
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}

              <form onSubmit={handleReply} style={s.composer}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleAttach(e.target.files?.[0])}
                />
                <button
                  type="button"
                  style={s.attachBtn}
                  title="Attach image"
                  onClick={() => fileRef.current?.click()}
                >
                  📎
                </button>
                <input
                  style={s.composerInput}
                  placeholder="Write a reply to the employee..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button
                  type="submit"
                  style={s.sendBtn}
                  disabled={sending || (!replyText.trim() && !replyImage)}
                >
                  {sending ? 'Sending...' : 'Send Reply'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {lightboxSrc && (
        <div style={s.lightbox} onClick={() => setLightboxSrc('')}>
          <img src={lightboxSrc} alt="Full view" style={s.lightboxImg} onClick={(e) => e.stopPropagation()} />
          <button type="button" style={s.lightboxClose} onClick={() => setLightboxSrc('')}>✕ Close</button>
        </div>
      )}
    </AdminShell>
  );
}

const s = {
  statsRow: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '16px' },
  statCard: { background: 'white', border: '1px solid #d8e7ea', borderTop: '3px solid #154d55', borderRadius: '14px', padding: '14px 16px', boxShadow: '0 4px 12px rgba(11,45,51,0.04)' },
  statLabel: { display: 'block', fontSize: '11.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#537178' },
  statVal: { display: 'block', fontSize: '24px', fontWeight: '800', color: '#0b2d33', marginTop: '4px' },
  inboxGrid: { display: 'grid', gridTemplateColumns: 'minmax(290px, 360px) 1fr', gap: '16px', minHeight: '620px' },
  listPane: { background: 'white', borderRadius: '16px', border: '1px solid #d8e7ea', display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '72vh' },
  filters: { padding: '12px', borderBottom: '1px solid #e6f1f3', display: 'flex', flexDirection: 'column', gap: '8px', background: '#f8fbfc' },
  searchInput: { width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1.5px solid #cfe1e4', fontSize: '13px', boxSizing: 'border-box' },
  select: { flex: 1, padding: '8px 10px', borderRadius: '9px', border: '1.5px solid #cfe1e4', fontSize: '12.5px', background: 'white', color: '#0b2d33' },
  ticketList: { flex: 1, overflowY: 'auto' },
  listItem: { width: '100%', textAlign: 'left', background: 'white', border: 'none', borderBottom: '1px solid #edf4f6', padding: '13px 14px', cursor: 'pointer', display: 'block' },
  listItemActive: { width: '100%', textAlign: 'left', background: '#e8f4f6', border: 'none', borderLeft: '3px solid #154d55', borderBottom: '1px solid #d5e8eb', padding: '13px 14px', cursor: 'pointer', display: 'block' },
  rowBetween: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
  tNo: { fontSize: '12.5px', fontWeight: '800', color: '#154d55' },
  badge: { padding: '2px 9px', borderRadius: '999px', fontSize: '10.5px', fontWeight: '700', border: '1px solid' },
  tSubject: { fontSize: '14px', fontWeight: '700', color: '#0b2d33', marginTop: '5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  tMeta: { fontSize: '12px', color: '#537178', marginTop: '3px' },
  tPreview: { fontSize: '12px', color: '#6b8b90', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  tTime: { fontSize: '11px', color: '#8aa3a8', marginTop: '5px' },
  chatPane: { background: 'white', borderRadius: '16px', border: '1px solid #d8e7ea', display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '72vh' },
  chatEmpty: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px', textAlign: 'center' },
  chatTop: { padding: '14px 18px', borderBottom: '1px solid #e6f1f3', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', background: '#f8fbfc' },
  chatTitle: { margin: '6px 0 3px', fontSize: '17px', fontWeight: '800', color: '#0b2d33' },
  catChip: { background: '#e5f3f5', color: '#154d55', padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '700' },
  refChip: { background: '#f0f4f5', color: '#37585e', padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '600' },
  statusSelect: { padding: '8px 12px', borderRadius: '9px', border: '1.5px solid #b8d3d8', background: 'white', fontSize: '13px', fontWeight: '700', color: '#0b2d33', cursor: 'pointer' },
  chatBody: { flex: 1, overflowY: 'auto', padding: '16px 18px', background: '#f4f8f9' },
  bubbleAdmin: { maxWidth: '75%', background: 'linear-gradient(135deg, #154d55 0%, #21737c 100%)', color: 'white', borderRadius: '16px 16px 4px 16px', padding: '10px 14px', boxShadow: '0 3px 10px rgba(11,45,51,0.14)' },
  bubbleUser: { maxWidth: '75%', background: 'white', color: '#0b2d33', border: '1px solid #d8e7ea', borderRadius: '16px 16px 16px 4px', padding: '10px 14px', boxShadow: '0 2px 8px rgba(11,45,51,0.05)' },
  senderAdmin: { fontSize: '10.5px', fontWeight: '700', color: '#b7e4ea', marginBottom: '4px' },
  senderUser: { fontSize: '10.5px', fontWeight: '700', color: '#154d55', marginBottom: '4px' },
  msgImg: { maxWidth: '280px', maxHeight: '240px', borderRadius: '10px', display: 'block', marginBottom: '6px', cursor: 'pointer' },
  msgText: { fontSize: '14px', lineHeight: '1.45', whiteSpace: 'pre-wrap' },
  timeAdmin: { fontSize: '10px', color: 'rgba(255,255,255,0.72)', textAlign: 'right', marginTop: '4px' },
  timeUser: { fontSize: '10px', color: '#78909c', textAlign: 'right', marginTop: '4px' },
  replyPreviewBar: { display: 'flex', alignItems: 'center', gap: '10px', background: '#e5f3f5', padding: '8px 16px', borderTop: '1px solid #cfe1e4' },
  replyThumb: { width: '38px', height: '38px', objectFit: 'cover', borderRadius: '8px' },
  removeSmall: { background: 'transparent', border: 'none', color: '#c62828', fontSize: '16px', fontWeight: '700', cursor: 'pointer' },
  composer: { display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderTop: '1px solid #e6f1f3', background: 'white' },
  attachBtn: { width: '38px', height: '38px', borderRadius: '10px', border: '1px solid #cfe1e4', background: '#f5fafb', fontSize: '18px', cursor: 'pointer', flexShrink: 0 },
  composerInput: { flex: 1, padding: '10px 12px', border: '1.5px solid #cfe1e4', borderRadius: '10px', fontSize: '14px', color: '#0b2d33', outline: 'none' },
  sendBtn: { padding: '10px 18px', borderRadius: '10px', border: 'none', background: '#154d55', color: 'white', fontSize: '13.5px', fontWeight: '700', cursor: 'pointer', flexShrink: 0 },
  empty: { padding: '32px', textAlign: 'center', color: '#537178', fontWeight: '600' },
  lightbox: { position: 'fixed', inset: 0, background: 'rgba(5,20,24,0.88)', zIndex: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' },
  lightboxImg: { maxWidth: '94vw', maxHeight: '82vh', borderRadius: '12px' },
  lightboxClose: { marginTop: '14px', padding: '9px 20px', borderRadius: '999px', border: 'none', background: 'white', color: '#0b2d33', fontWeight: '700', cursor: 'pointer' },
};
