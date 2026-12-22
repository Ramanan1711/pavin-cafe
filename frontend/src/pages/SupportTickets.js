import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import { compressImageFile } from '../utils/compressImage';
import AppIcon from '../components/AppIcon';

const CATEGORIES = ['Wallet', 'Meal Plan', 'Payment', 'Order', 'Other'];

const STATUS_META = {
  open: { label: 'Open', bg: '#fff3e0', color: '#e65100', border: '#ffcc80', step: 1 },
  in_progress: { label: 'In Progress', bg: '#e3f2fd', color: '#1565c0', border: '#90caf9', step: 2 },
  resolved: { label: 'Resolved', bg: '#e8f5e9', color: '#2e7d32', border: '#a5d6a7', step: 3 },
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

const ClipIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  </svg>
);

const SendIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);

const CameraIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

export default function SupportTickets() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('list'); // 'list' | 'new' | 'chat'
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [recentOrders, setRecentOrders] = useState([]);
  const [isDragging, setIsDragging] = useState(false);

  // Create form
  const [category, setCategory] = useState('Meal Plan');
  const [subject, setSubject] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [description, setDescription] = useState('');
  const [imageData, setImageData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const createFileRef = useRef(null);

  // Chat thread
  const [activeTicket, setActiveTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState('');
  const [sending, setSending] = useState(false);
  const replyFileRef = useRef(null);
  const chatEndRef = useRef(null);

  // Lightbox
  const [lightboxSrc, setLightboxSrc] = useState('');

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await API.get('/tickets/my');
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch {
      if (!silent) toast.error('Could not load your tickets');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTickets();
    // Load recent orders for 1-tap Reference ID auto-fill
    API.get('/orders/my')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setRecentOrders(list.slice(0, 5));
      })
      .catch(() => {});
  }, [loadTickets]);

  // Live auto-refresh while viewing a chat thread (every 10s)
  useEffect(() => {
    if (tab !== 'chat' || !activeTicket?.id) return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await API.get(`/tickets/${activeTicket.id}`);
        if (res.data?.ticket) setActiveTicket(res.data.ticket);
        if (Array.isArray(res.data?.messages)) {
          setMessages((prev) => (res.data.messages.length !== prev.length ? res.data.messages : prev));
        }
      } catch {
        // silent background poll
      }
    }, 10000);
    return () => clearInterval(timer);
  }, [tab, activeTicket?.id]);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, tab]);

  const openTicket = async (t) => {
    setTab('chat');
    setActiveTicket(t);
    setMessages([]);
    setReplyText('');
    setReplyImage('');
    setChatLoading(true);
    try {
      const res = await API.get(`/tickets/${t.id}`);
      setActiveTicket(res.data.ticket);
      setMessages(res.data.messages || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load ticket');
      setTab('list');
    } finally {
      setChatLoading(false);
    }
  };

  const handlePickImage = async (file, setter) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setter(compressed);
      toast.success('Screenshot attached');
    } catch (err) {
      toast.error(err.message || 'Could not attach image');
    }
  };

  const handlePasteImage = (e, setter) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (file) handlePickImage(file, setter);
        return;
      }
    }
  };

  const handleDropImage = (e, setter) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handlePickImage(file, setter);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!subject.trim()) return toast.error('Please enter a subject');
    if (!description.trim() && !imageData) {
      return toast.error('Please add a description or attach a photo/screenshot');
    }
    setSubmitting(true);
    try {
      const res = await API.post('/tickets', {
        category,
        subject: subject.trim(),
        reference_id: referenceId.trim() || null,
        message: description.trim(),
        image_data: imageData || null,
      });
      toast.success(`Ticket ${res.data.ticket.ticket_number} created!`);
      setSubject('');
      setReferenceId('');
      setDescription('');
      setImageData('');
      if (createFileRef.current) createFileRef.current.value = '';
      await loadTickets(true);
      setActiveTicket(res.data.ticket);
      setMessages(res.data.messages || []);
      setTab('chat');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e) => {
    if (e) e.preventDefault();
    if (!activeTicket || sending) return;
    if (!replyText.trim() && !replyImage) return;
    setSending(true);
    try {
      const res = await API.post(`/tickets/${activeTicket.id}/messages`, {
        message: replyText.trim(),
        image_data: replyImage || null,
      });
      setActiveTicket((prev) => ({ ...prev, ...res.data.ticket }));
      setMessages((prev) => [...prev, res.data.message]);
      setReplyText('');
      setReplyImage('');
      if (replyFileRef.current) replyFileRef.current.value = '';
      loadTickets(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send message');
    } finally {
      setSending(false);
    }
  };

  const badge = (status) => {
    const m = STATUS_META[status] || STATUS_META.open;
    return (
      <span style={{ ...s.statusBadge, background: m.bg, color: m.color, borderColor: m.border }}>
        {m.label}
      </span>
    );
  };

  const renderProgress = (status) => {
    const currentStep = STATUS_META[status]?.step || 1;
    const steps = ['Open', 'In Progress', 'Resolved'];
    return (
      <div style={s.progressBar}>
        {steps.map((label, idx) => {
          const stepNum = idx + 1;
          const done = stepNum <= currentStep;
          return (
            <React.Fragment key={label}>
              <div style={s.progressStep}>
                <span style={{ ...s.progressDot, background: done ? '#154d55' : '#d5e4e7', color: done ? 'white' : '#78909c' }}>
                  {done ? '✓' : stepNum}
                </span>
                <span style={{ fontSize: '11px', fontWeight: done ? '700' : '500', color: done ? '#0b2d33' : '#78909c' }}>
                  {label}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <div style={{ ...s.progressLine, background: stepNum < currentStep ? '#154d55' : '#dce8eb' }} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  return (
    <div style={s.page}>
      <header style={s.header}>
        <button
          type="button"
          style={s.backBtn}
          onClick={() => (tab === 'chat' ? setTab('list') : navigate('/profile'))}
        >
          ← Back
        </button>
        <div style={{ textAlign: 'center' }}>
          <h1 style={s.headerTitle}>
            {tab === 'chat' && activeTicket ? activeTicket.ticket_number : 'Help & Support'}
          </h1>
          {tab === 'chat' && (
            <span style={{ fontSize: '10.5px', color: '#b7e4ea' }}>Live updates every 10s</span>
          )}
        </div>
        <div style={{ width: '64px' }} />
      </header>

      {tab !== 'chat' && (
        <div style={s.tabs}>
          <button
            type="button"
            style={tab === 'list' ? s.tabActive : s.tab}
            onClick={() => setTab('list')}
          >
            My Tickets ({tickets.length})
          </button>
          <button
            type="button"
            style={tab === 'new' ? s.tabActive : s.tab}
            onClick={() => setTab('new')}
          >
            + Raise Issue
          </button>
        </div>
      )}

      <main style={s.body}>
        {/* ── MY TICKETS LIST ── */}
        {tab === 'list' && (
          <>
            {loading ? (
              <div style={s.empty}>Loading your tickets...</div>
            ) : tickets.length === 0 ? (
              <div style={s.emptyCard}>
                <div style={{ marginBottom: '8px' }}><AppIcon name="ticket" size={38} color="#154d55" /></div>
                <p style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: '700', color: '#0b2d33' }}>
                  No support tickets yet
                </p>
                <p style={{ margin: '0 0 18px', fontSize: '13.5px', color: '#537178' }}>
                  Facing a wallet, meal plan, payment, or order issue? Attach a screenshot and chat directly with our team.
                </p>
                <button type="button" style={s.primaryBtn} onClick={() => setTab('new')}>
                  + Raise Your First Issue
                </button>
              </div>
            ) : (
              tickets.map((t) => {
                const hasAdminReply = t.last_sender_role === 'admin' && t.status !== 'resolved';
                return (
                  <button
                    key={t.id}
                    type="button"
                    style={hasAdminReply ? s.ticketCardHighlight : s.ticketCard}
                    onClick={() => openTicket(t)}
                  >
                    <div style={s.ticketTop}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={s.ticketNo}>{t.ticket_number}</span>
                        {hasAdminReply && <span style={s.repliedPill}>Support Replied</span>}
                      </div>
                      {badge(t.status)}
                    </div>
                    <div style={s.ticketSubject}>{t.subject}</div>
                    <div style={s.ticketMeta}>
                      <span style={s.catChip}>{t.category}</span>
                      {t.reference_id && <span style={s.refText}>Ref: {t.reference_id}</span>}
                      <span style={s.metaRight}>{fmtTime(t.updated_at)}</span>
                    </div>
                    {(t.last_message || t.last_has_image) && (
                      <div style={s.previewRow}>
                        <strong style={{ color: t.last_sender_role === 'admin' ? '#154d55' : '#537178' }}>
                          {t.last_sender_role === 'admin' ? 'Support: ' : 'You: '}
                        </strong>
                        {t.last_has_image ? 'Screenshot · ' : ''}
                        {t.last_message || 'Photo attached'}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </>
        )}

        {/* ── RAISE ISSUE FORM ── */}
        {tab === 'new' && (
          <form
            onSubmit={handleCreate}
            onPaste={(e) => handlePasteImage(e, setImageData)}
            style={s.formCard}
          >
            <h2 style={s.formTitle}>Raise an Issue</h2>
            <p style={s.formSub}>
              Attach or paste a screenshot (<strong>Ctrl+V / ⌘V</strong>) so our team can resolve it faster.
            </p>

            <label style={s.label}>Category *</label>
            <div style={s.catGrid}>
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  style={category === c ? s.catBtnActive : s.catBtn}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>

            <label style={s.label}>Subject *</label>
            <input
              style={s.input}
              placeholder="e.g., Meal plan amount deducted twice"
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />

            <label style={s.label}>Reference ID (Optional)</label>
            <input
              style={s.input}
              placeholder="Bill No (e.g., SG2026-12345) or Payment ID"
              maxLength={80}
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
            />
            {recentOrders.length > 0 && (
              <div style={{ marginTop: '8px' }}>
                <span style={{ fontSize: '11px', color: '#6b8b90', fontWeight: '600', display: 'block', marginBottom: '5px' }}>
                  Quick pick from your recent orders:
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {recentOrders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      style={referenceId === o.bill_number ? s.refPickActive : s.refPick}
                      onClick={() => {
                        setReferenceId(o.bill_number);
                        setCategory('Order');
                      }}
                    >
                      {o.bill_number} · ₹{Number(o.total_amount || 0).toFixed(0)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label style={s.label}>Description *</label>
            <textarea
              style={{ ...s.input, minHeight: '110px', resize: 'vertical' }}
              placeholder="Tell us what happened..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <label style={s.label}>Photo / Screenshot (Optional)</label>
            <input
              ref={createFileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => handlePickImage(e.target.files?.[0], setImageData)}
            />
            {!imageData ? (
              <button
                type="button"
                style={isDragging ? { ...s.uploadBox, borderColor: '#154d55', background: '#e5f3f5' } : s.uploadBox}
                onClick={() => createFileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => handleDropImage(e, setImageData)}
              >
                <span style={{ color: '#154d55' }}><CameraIcon /></span>
                <span style={{ fontSize: '13.5px', fontWeight: '600', color: '#154d55' }}>
                  Click, drag &amp; drop, or press Ctrl+V to paste screenshot
                </span>
                <span style={{ fontSize: '11.5px', color: '#6b8b90' }}>JPG, PNG or WebP (auto-compressed)</span>
              </button>
            ) : (
              <div style={s.previewBox}>
                <img
                  src={imageData}
                  alt="Attachment preview"
                  style={s.previewImg}
                  onClick={() => setLightboxSrc(imageData)}
                />
                <button
                  type="button"
                  style={s.removeImgBtn}
                  onClick={() => {
                    setImageData('');
                    if (createFileRef.current) createFileRef.current.value = '';
                  }}
                >
                  ✕ Remove
                </button>
              </div>
            )}

            <button type="submit" style={{ ...s.primaryBtn, marginTop: '18px', width: '100%' }} disabled={submitting}>
              {submitting ? 'Submitting Ticket...' : 'Submit Issue Ticket'}
            </button>
          </form>
        )}

        {/* ── CHAT CONVERSATION ── */}
        {tab === 'chat' && activeTicket && (
          <div style={s.chatWrap}>
            <div style={s.chatHeaderCard}>
              <div style={s.ticketTop}>
                <span style={s.catChip}>{activeTicket.category}</span>
                {badge(activeTicket.status)}
              </div>
              <div style={{ fontSize: '16px', fontWeight: '700', color: '#0b2d33', marginTop: '6px' }}>
                {activeTicket.subject}
              </div>
              {activeTicket.reference_id && (
                <div style={{ fontSize: '12px', color: '#537178', marginTop: '4px' }}>
                  Reference: <strong>{activeTicket.reference_id}</strong>
                </div>
              )}
              {renderProgress(activeTicket.status)}
            </div>

            <div style={s.chatMessages}>
              {chatLoading ? (
                <div style={s.empty}>Loading conversation...</div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_role === 'customer';
                  return (
                    <div
                      key={m.id}
                      style={{
                        display: 'flex',
                        justifyContent: isMine ? 'flex-end' : 'flex-start',
                        marginBottom: '10px',
                      }}
                    >
                      <div style={isMine ? s.bubbleMine : s.bubbleAdmin}>
                        <div style={isMine ? s.senderMine : s.senderAdmin}>
                          {isMine ? 'You' : (m.sender_name || 'Support Team')}
                        </div>
                        {m.image_data && (
                          <img
                            src={m.image_data}
                            alt="Ticket attachment"
                            style={s.msgImg}
                            onClick={() => setLightboxSrc(m.image_data)}
                          />
                        )}
                        {m.message && <div style={s.msgText}>{m.message}</div>}
                        <div style={isMine ? s.timeMine : s.timeAdmin}>{fmtTime(m.created_at)}</div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {replyImage && (
              <div style={s.replyPreviewBar}>
                <img src={replyImage} alt="Reply preview" style={s.replyThumb} />
                <span style={{ flex: 1, fontSize: '12.5px', color: '#154d55', fontWeight: '600' }}>
                  Photo ready to send
                </span>
                <button
                  type="button"
                  style={s.removeSmallBtn}
                  onClick={() => {
                    setReplyImage('');
                    if (replyFileRef.current) replyFileRef.current.value = '';
                  }}
                >
                  ✕
                </button>
              </div>
            )}

            <form
              onSubmit={handleSendReply}
              onPaste={(e) => handlePasteImage(e, setReplyImage)}
              style={s.composer}
            >
              <input
                ref={replyFileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => handlePickImage(e.target.files?.[0], setReplyImage)}
              />
              <button
                type="button"
                style={s.attachBtn}
                title="Attach photo or screenshot"
                onClick={() => replyFileRef.current?.click()}
              >
                <ClipIcon />
              </button>
              <textarea
                rows={1}
                style={s.composerInput}
                placeholder="Type a message or paste screenshot (Enter to send)..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendReply();
                  }
                }}
              />
              <button
                type="submit"
                style={s.sendBtn}
                disabled={sending || (!replyText.trim() && !replyImage)}
              >
                <SendIcon />
                <span>{sending ? '...' : 'Send'}</span>
              </button>
            </form>
          </div>
        )}
      </main>

      {lightboxSrc && (
        <div style={s.lightbox} onClick={() => setLightboxSrc('')}>
          <img src={lightboxSrc} alt="Full view" style={s.lightboxImg} onClick={(e) => e.stopPropagation()} />
          <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
            <a
              href={lightboxSrc}
              download="ticket-screenshot.jpg"
              style={{ ...s.lightboxClose, textDecoration: 'none', background: '#154d55', color: 'white' }}
              onClick={(e) => e.stopPropagation()}
            >
              Download
            </a>
            <button type="button" style={s.lightboxClose} onClick={() => setLightboxSrc('')}>✕ Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  page: { minHeight: '100vh', background: '#f3f7f8', display: 'flex', flexDirection: 'column' },
  header: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 60%, #237882 100%)',
    color: 'white',
    padding: '13px 18px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    boxShadow: '0 4px 14px rgba(11,45,51,0.16)',
  },
  backBtn: {
    background: 'rgba(255,255,255,0.14)',
    color: 'white',
    border: '1px solid rgba(255,255,255,0.24)',
    borderRadius: '10px',
    padding: '7px 13px',
    fontSize: '13.5px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  headerTitle: { margin: 0, fontSize: '17.5px', fontWeight: '700' },
  tabs: {
    display: 'flex',
    gap: '8px',
    padding: '12px 16px',
    background: 'white',
    borderBottom: '1px solid #d8e7ea',
    justifyContent: 'center',
  },
  tab: {
    padding: '8px 18px',
    borderRadius: '999px',
    border: '1px solid #cfe1e4',
    background: '#f5fafb',
    color: '#154d55',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  tabActive: {
    padding: '8px 18px',
    borderRadius: '999px',
    border: 'none',
    background: 'linear-gradient(135deg, #154d55 0%, #2b8690 100%)',
    color: 'white',
    fontSize: '13px',
    fontWeight: '700',
    cursor: 'pointer',
  },
  body: { width: '100%', maxWidth: '700px', margin: '0 auto', padding: '16px', flex: 1, boxSizing: 'border-box', display: 'flex', flexDirection: 'column' },
  empty: { textAlign: 'center', padding: '36px', color: '#537178', fontWeight: '600' },
  emptyCard: {
    background: 'white',
    borderRadius: '18px',
    border: '1px solid #d8e7ea',
    padding: '38px 24px',
    textAlign: 'center',
    boxShadow: '0 6px 20px rgba(11,45,51,0.05)',
  },
  ticketCard: {
    width: '100%',
    textAlign: 'left',
    background: 'white',
    borderRadius: '14px',
    border: '1px solid #d8e7ea',
    padding: '14px 16px',
    marginBottom: '10px',
    cursor: 'pointer',
    boxShadow: '0 3px 10px rgba(11,45,51,0.04)',
    boxSizing: 'border-box',
  },
  ticketCardHighlight: {
    width: '100%',
    textAlign: 'left',
    background: '#f2fbfc',
    borderRadius: '14px',
    border: '1.5px solid #2b8690',
    padding: '14px 16px',
    marginBottom: '10px',
    cursor: 'pointer',
    boxShadow: '0 4px 14px rgba(21,77,85,0.08)',
    boxSizing: 'border-box',
  },
  repliedPill: { background: '#154d55', color: 'white', padding: '2px 8px', borderRadius: '999px', fontSize: '10px', fontWeight: '700' },
  ticketTop: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' },
  ticketNo: { fontSize: '13px', fontWeight: '800', color: '#154d55' },
  statusBadge: { padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: '700', border: '1px solid' },
  ticketSubject: { fontSize: '15px', fontWeight: '700', color: '#0b2d33', marginTop: '6px' },
  ticketMeta: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '6px' },
  catChip: { background: '#e5f3f5', color: '#154d55', padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: '700' },
  refText: { fontSize: '11.5px', color: '#537178' },
  metaRight: { marginLeft: 'auto', fontSize: '11.5px', color: '#78909c' },
  previewRow: { fontSize: '12.5px', color: '#537178', marginTop: '8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  formCard: {
    background: 'white',
    borderRadius: '18px',
    border: '1px solid #d8e7ea',
    padding: '22px',
    boxShadow: '0 6px 20px rgba(11,45,51,0.05)',
  },
  formTitle: { margin: 0, fontSize: '18px', fontWeight: '800', color: '#0b2d33' },
  formSub: { margin: '4px 0 14px', fontSize: '13px', color: '#537178' },
  label: { display: 'block', fontSize: '11.5px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#154d55', margin: '14px 0 6px' },
  catGrid: { display: 'flex', flexWrap: 'wrap', gap: '8px' },
  catBtn: { padding: '7px 14px', borderRadius: '999px', border: '1px solid #cfe1e4', background: '#f5fafb', color: '#154d55', fontSize: '12.5px', fontWeight: '600', cursor: 'pointer' },
  catBtnActive: { padding: '7px 14px', borderRadius: '999px', border: 'none', background: '#154d55', color: 'white', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer' },
  refPick: { padding: '5px 10px', borderRadius: '8px', border: '1px solid #cfe1e4', background: '#f7fbfc', color: '#154d55', fontSize: '11.5px', fontWeight: '600', cursor: 'pointer' },
  refPickActive: { padding: '5px 10px', borderRadius: '8px', border: '1px solid #154d55', background: '#154d55', color: 'white', fontSize: '11.5px', fontWeight: '700', cursor: 'pointer' },
  input: { width: '100%', padding: '11px 13px', border: '1.5px solid #cfe1e4', borderRadius: '10px', fontSize: '14px', color: '#0b2d33', background: '#f8fbfc', boxSizing: 'border-box', fontFamily: 'inherit' },
  uploadBox: {
    width: '100%',
    border: '1.5px dashed #8dbcc3',
    borderRadius: '12px',
    background: '#f5fafb',
    padding: '22px 14px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  previewBox: { position: 'relative', display: 'inline-block', borderRadius: '12px', overflow: 'hidden', border: '1px solid #cfe1e4' },
  previewImg: { maxWidth: '100%', maxHeight: '220px', display: 'block', cursor: 'pointer' },
  removeImgBtn: { position: 'absolute', top: '8px', right: '8px', background: 'rgba(11,45,51,0.82)', color: 'white', border: 'none', borderRadius: '999px', padding: '5px 10px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' },
  primaryBtn: { padding: '12px 22px', border: 'none', borderRadius: '11px', background: 'linear-gradient(135deg, #154d55 0%, #2b8690 100%)', color: 'white', fontSize: '14.5px', fontWeight: '700', cursor: 'pointer' },
  chatWrap: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 'calc(100vh - 105px)' },
  chatHeaderCard: { background: 'white', borderRadius: '14px', border: '1px solid #d8e7ea', padding: '12px 15px', marginBottom: '12px' },
  progressBar: { display: 'flex', alignItems: 'center', marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #edf4f6' },
  progressStep: { display: 'flex', alignItems: 'center', gap: '6px' },
  progressDot: { width: '20px', height: '20px', borderRadius: '999px', fontSize: '10.5px', fontWeight: '800', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  progressLine: { flex: 1, height: '2px', margin: '0 8px', borderRadius: '2px' },
  chatMessages: { flex: 1, overflowY: 'auto', padding: '4px 2px 12px' },
  bubbleMine: { maxWidth: '80%', background: 'linear-gradient(135deg, #154d55 0%, #21737c 100%)', color: 'white', borderRadius: '16px 16px 4px 16px', padding: '10px 13px', boxShadow: '0 3px 10px rgba(11,45,51,0.14)' },
  bubbleAdmin: { maxWidth: '80%', background: 'white', color: '#0b2d33', border: '1px solid #d8e7ea', borderRadius: '16px 16px 16px 4px', padding: '10px 13px', boxShadow: '0 2px 8px rgba(11,45,51,0.05)' },
  senderMine: { fontSize: '10.5px', fontWeight: '700', color: '#b7e4ea', marginBottom: '4px' },
  senderAdmin: { fontSize: '10.5px', fontWeight: '700', color: '#154d55', marginBottom: '4px' },
  msgImg: { maxWidth: '240px', maxHeight: '220px', borderRadius: '10px', display: 'block', marginBottom: '6px', cursor: 'pointer' },
  msgText: { fontSize: '14px', lineHeight: '1.45', whiteSpace: 'pre-wrap' },
  timeMine: { fontSize: '10px', color: 'rgba(255,255,255,0.72)', textAlign: 'right', marginTop: '4px' },
  timeAdmin: { fontSize: '10px', color: '#78909c', textAlign: 'right', marginTop: '4px' },
  replyPreviewBar: { display: 'flex', alignItems: 'center', gap: '10px', background: '#e5f3f5', borderRadius: '12px', padding: '8px 12px', marginBottom: '8px' },
  replyThumb: { width: '40px', height: '40px', objectFit: 'cover', borderRadius: '8px' },
  removeSmallBtn: { background: 'transparent', border: 'none', color: '#c62828', fontSize: '16px', fontWeight: '700', cursor: 'pointer' },
  composer: { display: 'flex', alignItems: 'center', gap: '8px', background: 'white', border: '1px solid #d8e7ea', borderRadius: '14px', padding: '8px', boxShadow: '0 4px 14px rgba(11,45,51,0.06)' },
  attachBtn: { width: '38px', height: '38px', borderRadius: '10px', border: '1px solid #cfe1e4', background: '#f5fafb', color: '#154d55', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 },
  composerInput: { flex: 1, border: 'none', outline: 'none', fontSize: '14px', padding: '8px 6px', color: '#0b2d33', background: 'transparent', resize: 'none', fontFamily: 'inherit' },
  sendBtn: { padding: '9px 15px', borderRadius: '10px', border: 'none', background: '#154d55', color: 'white', fontSize: '13.5px', fontWeight: '700', cursor: 'pointer', flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '6px' },
  lightbox: { position: 'fixed', inset: 0, background: 'rgba(5,20,24,0.88)', zIndex: 200, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' },
  lightboxImg: { maxWidth: '94vw', maxHeight: '82vh', borderRadius: '12px', boxShadow: '0 20px 60px rgba(0,0,0,0.45)' },
  lightboxClose: { padding: '9px 20px', borderRadius: '999px', border: 'none', background: 'white', color: '#0b2d33', fontWeight: '700', fontSize: '13.5px', cursor: 'pointer' },
};
