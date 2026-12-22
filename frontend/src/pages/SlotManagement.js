import React, { useState, useEffect, useMemo } from 'react';
import API from '../api';
import AdminShell from '../components/AdminShell';
import toast from 'react-hot-toast';
import './SlotManagement.css';

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];

const MealIcon = ({ type, size = 17 }) => {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.9',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  if (type === 'Breakfast') {
    return (
      <svg {...props}>
        <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
        <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
        <line x1="6" y1="2" x2="6" y2="4" />
        <line x1="10" y1="2" x2="10" y2="4" />
        <line x1="14" y1="2" x2="14" y2="4" />
      </svg>
    );
  }
  if (type === 'Snacks') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 10h.01M15 9h.01M12 15h.01M10 14h.01" />
      </svg>
    );
  }
  if (type === 'Dinner') {
    return (
      <svg {...props}>
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
};

const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

const EditIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const TrashIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </svg>
);

export default function SlotManagement() {
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeMealFilter, setActiveMealFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editSlot, setEditSlot] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    meal_type: 'Lunch',
    slot_name: '',
    start_time: '',
    end_time: '',
    is_active: true,
  });

  useEffect(() => {
    fetchSlots();
  }, []);

  useEffect(() => {
    if (!showForm) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showForm]);

  const fetchSlots = async () => {
    setLoading(true);
    try {
      const res = await API.get('/slots');
      setSlots(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast.error('Could not load pickup slots');
    } finally {
      setLoading(false);
    }
  };

  const closeModal = () => {
    setShowForm(false);
    setEditSlot(null);
    setForm({ meal_type: 'Lunch', slot_name: '', start_time: '', end_time: '', is_active: true });
  };

  const openNew = (defaultMeal = 'Lunch') => {
    setEditSlot(null);
    setForm({ meal_type: defaultMeal, slot_name: '', start_time: '', end_time: '', is_active: true });
    setShowForm(true);
  };

  const openEdit = (slot) => {
    setEditSlot(slot);
    setForm({
      meal_type: slot.meal_type,
      slot_name: slot.slot_name,
      start_time: slot.start_time,
      end_time: slot.end_time,
      is_active: slot.is_active,
    });
    setShowForm(true);
  };

  const saveSlot = async (e) => {
    if (e) e.preventDefault();
    if (!form.slot_name.trim() || !form.start_time.trim() || !form.end_time.trim()) {
      return toast.error('Fill all required fields');
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        slot_name: form.slot_name.trim(),
        start_time: form.start_time.trim(),
        end_time: form.end_time.trim(),
      };
      if (editSlot) {
        await API.put(`/slots/${editSlot.id}`, payload);
        toast.success('Slot updated!');
      } else {
        await API.post('/slots', payload);
        toast.success('Slot created!');
      }
      closeModal();
      fetchSlots();
    } catch {
      toast.error('Failed to save slot');
    } finally {
      setSaving(false);
    }
  };

  const deleteSlot = async (id) => {
    if (!window.confirm('Delete this pickup slot?')) return;
    try {
      await API.delete(`/slots/${id}`);
      fetchSlots();
      toast.success('Slot deleted');
    } catch {
      toast.error('Failed to delete slot');
    }
  };

  const toggleActive = async (slot) => {
    try {
      await API.put(`/slots/${slot.id}`, { ...slot, is_active: !slot.is_active });
      toast.success(slot.is_active ? 'Slot paused' : 'Slot activated');
      fetchSlots();
    } catch {
      toast.error('Could not update slot status');
    }
  };

  const groupedSlots = useMemo(
    () =>
      MEAL_TYPES.reduce((acc, type) => {
        acc[type] = slots.filter((s) => s.meal_type === type);
        return acc;
      }, {}),
    [slots]
  );

  const activeCount = slots.filter((s) => s.is_active).length;
  const inactiveCount = slots.length - activeCount;
  const coveredMeals = MEAL_TYPES.filter((t) => groupedSlots[t].some((s) => s.is_active)).length;
  const visibleMeals = activeMealFilter === 'All' ? MEAL_TYPES : [activeMealFilter];

  return (
    <AdminShell
      title="Pickup Slots"
      flush
      headerRight={
        <button type="button" className="sl-add-btn" onClick={() => openNew(activeMealFilter === 'All' ? 'Lunch' : activeMealFilter)}>
          + New Slot
        </button>
      }
    >
      <div className="sl-wrap">
        {/* KPI Strip */}
        <section className="sl-kpi-grid" aria-label="Slot metrics">
          <div className="sl-kpi-card">
            <span className="sl-kpi-label">Total Slots</span>
            <span className="sl-kpi-value">{slots.length}</span>
          </div>
          <div className="sl-kpi-card is-active">
            <span className="sl-kpi-label">Active Now</span>
            <span className="sl-kpi-value" style={{ color: '#167a4b' }}>{activeCount}</span>
          </div>
          <div className="sl-kpi-card is-muted">
            <span className="sl-kpi-label">Paused / Inactive</span>
            <span className="sl-kpi-value" style={{ color: '#607d8b' }}>{inactiveCount}</span>
          </div>
          <div className="sl-kpi-card">
            <span className="sl-kpi-label">Meals Covered</span>
            <span className="sl-kpi-value">{coveredMeals} / {MEAL_TYPES.length}</span>
          </div>
        </section>

        {/* Filter Pills */}
        <div className="sl-toolbar">
          <div className="sl-filter-bar" role="tablist" aria-label="Filter by meal type">
            {['All', ...MEAL_TYPES].map((type) => (
              <button
                key={type}
                type="button"
                className={`sl-pill ${activeMealFilter === type ? 'is-active' : ''}`}
                onClick={() => setActiveMealFilter(type)}
              >
                {type !== 'All' && <MealIcon type={type} size={14} />}
                <span>{type}</span>
                <span className="sl-pill-count">
                  {type === 'All' ? slots.length : groupedSlots[type].length}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="sl-info-banner">
          <ClockIcon />
          <span>Create pickup time windows for each meal type. Customers choose their preferred active slot while ordering.</span>
        </div>

        {loading ? (
          <div className="sl-empty-card">Loading pickup slots...</div>
        ) : (
          visibleMeals.map((type) => (
            <section key={type} className="sl-section">
              <div className="sl-section-head">
                <div className="sl-section-title-group">
                  <span className="sl-section-icon">
                    <MealIcon type={type} size={17} />
                  </span>
                  <h2 className="sl-section-title">{type}</h2>
                  <span className="sl-section-badge">
                    {groupedSlots[type].length} {groupedSlots[type].length === 1 ? 'slot' : 'slots'}
                  </span>
                </div>
                <button type="button" className="sl-quick-add" onClick={() => openNew(type)}>
                  + Add {type} Slot
                </button>
              </div>

              {groupedSlots[type].length === 0 ? (
                <div className="sl-empty-card">
                  <span>No {type.toLowerCase()} pickup slots configured yet.</span>
                  <button type="button" className="sl-quick-add" onClick={() => openNew(type)}>
                    Create first slot
                  </button>
                </div>
              ) : (
                <div className="sl-grid">
                  {groupedSlots[type].map((slot) => (
                    <div key={slot.id} className={`sl-card ${slot.is_active ? '' : 'is-inactive'}`}>
                      <div className="sl-card-top">
                        <h3 className="sl-slot-name">{slot.slot_name}</h3>
                        <span className={`sl-status-pill ${slot.is_active ? 'is-on' : 'is-off'}`}>
                          <span className="sl-status-dot" />
                          {slot.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      <div className="sl-time-box">
                        <ClockIcon />
                        <span>{slot.start_time}</span>
                        <span className="sl-time-arrow">→</span>
                        <span>{slot.end_time}</span>
                      </div>

                      <div className="sl-actions">
                        <button type="button" className="sl-btn-edit" onClick={() => openEdit(slot)}>
                          <EditIcon />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className={`sl-btn-toggle ${slot.is_active ? 'is-pause' : 'is-activate'}`}
                          onClick={() => toggleActive(slot)}
                        >
                          {slot.is_active ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="sl-btn-delete"
                          onClick={() => deleteSlot(slot.id)}
                          title="Delete slot"
                          aria-label={`Delete ${slot.slot_name}`}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>

      {showForm && (
        <div className="sl-modal-backdrop" onClick={closeModal}>
          <div className="sl-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sl-modal-head">
              <h2 className="sl-modal-title">{editSlot ? 'Edit Pickup Slot' : 'Create Pickup Slot'}</h2>
              <button type="button" className="sl-modal-close" onClick={closeModal} aria-label="Close">✕</button>
            </div>

            <form className="sl-modal-body" onSubmit={saveSlot}>
              <label className="sl-label">Meal Type</label>
              <select
                className="sl-select"
                value={form.meal_type}
                onChange={(e) => setForm({ ...form, meal_type: e.target.value })}
              >
                {MEAL_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>

              <label className="sl-label">Slot Name</label>
              <input
                className="sl-input"
                placeholder="e.g. Slot 1 (12:30 PM – 1:00 PM)"
                value={form.slot_name}
                onChange={(e) => setForm({ ...form, slot_name: e.target.value })}
                required
              />

              <div className="sl-row2">
                <div>
                  <label className="sl-label">Start Time</label>
                  <input
                    className="sl-input"
                    placeholder="e.g. 12:30 PM"
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="sl-label">End Time</label>
                  <input
                    className="sl-input"
                    placeholder="e.g. 1:00 PM"
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                    required
                  />
                </div>
              </div>

              {editSlot && (
                <div className="sl-switch-row">
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0b2d33' }}>Active Slot</div>
                    <div style={{ fontSize: '11.5px', color: '#5b7c82' }}>Visible for customer selection</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    style={{ width: '20px', height: '20px', accentColor: '#154d55', cursor: 'pointer' }}
                  />
                </div>
              )}

              <div className="sl-modal-actions">
                <button type="submit" className="sl-save-btn" disabled={saving}>
                  {saving ? 'Saving...' : editSlot ? 'Update Slot' : 'Create Slot'}
                </button>
                <button type="button" className="sl-cancel-btn" onClick={closeModal}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
