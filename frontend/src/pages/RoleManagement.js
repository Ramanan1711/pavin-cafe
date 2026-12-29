import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import API from '../api';
import AdminShell, {
  ASSIGNABLE_ADMIN_SECTIONS,
  ASSIGNABLE_ADMIN_PAGES,
} from '../components/AdminShell';
import AppIcon from '../components/AppIcon';

const ALL_PAGE_PATHS = ASSIGNABLE_ADMIN_PAGES.map((p) => p.path);

// Formats stored allowed_pages entries (e.g. '/admin' or '/admin:menu') into readable chips.
function formatPermissionChips(allowedPages) {
  const list = Array.isArray(allowedPages) && allowedPages.length > 0 ? allowedPages : ['/admin-orders'];
  const chips = [];
  for (const page of ASSIGNABLE_ADMIN_PAGES) {
    if (list.includes(page.path)) {
      chips.push(page.subPages ? `${page.label} (All)` : page.label);
    } else if (page.subPages) {
      const granted = page.subPages.filter((sp) => list.includes(`${page.path}:${sp.id}`));
      if (granted.length > 0) {
        chips.push(`${page.label}: ${granted.map((sp) => sp.label).join(', ')}`);
      }
    }
  }
  return chips;
}

function PageChecklist({ selected, onChange, maxHeight }) {
  const [expanded, setExpanded] = useState({});

  const isParentChecked = (page) => {
    if (selected.includes(page.path)) return true;
    if (!page.subPages) return false;
    return page.subPages.every((sp) => selected.includes(`${page.path}:${sp.id}`));
  };

  const isParentPartial = (page) => {
    if (!page.subPages || selected.includes(page.path)) return false;
    const count = page.subPages.filter((sp) => selected.includes(`${page.path}:${sp.id}`)).length;
    return count > 0 && count < page.subPages.length;
  };

  const isSubChecked = (page, subId) =>
    selected.includes(page.path) || selected.includes(`${page.path}:${subId}`);

  const toggleParent = (page) => {
    const subKeys = (page.subPages || []).map((sp) => `${page.path}:${sp.id}`);
    const withoutThis = selected.filter((p) => p !== page.path && !subKeys.includes(p));
    if (isParentChecked(page)) {
      if (withoutThis.length === 0) {
        toast.error('At least one page must remain selected');
        return;
      }
      onChange(withoutThis);
    } else {
      onChange([...withoutThis, page.path]);
    }
  };

  const toggleSub = (page, subId) => {
    const subKey = `${page.path}:${subId}`;
    const allSubKeys = page.subPages.map((sp) => `${page.path}:${sp.id}`);
    let next;
    if (selected.includes(page.path)) {
      next = [
        ...selected.filter((p) => p !== page.path),
        ...allSubKeys.filter((k) => k !== subKey),
      ];
    } else if (selected.includes(subKey)) {
      next = selected.filter((p) => p !== subKey);
    } else {
      const added = [...selected, subKey];
      const allNowChecked = allSubKeys.every((k) => added.includes(k));
      next = allNowChecked
        ? [...added.filter((k) => !allSubKeys.includes(k)), page.path]
        : added;
    }
    if (next.length === 0) {
      toast.error('At least one page must remain selected');
      return;
    }
    onChange(next);
  };

  const selectedCount = ASSIGNABLE_ADMIN_PAGES.filter(
    (p) => selected.includes(p.path) || (p.subPages && p.subPages.some((sp) => selected.includes(`${p.path}:${sp.id}`)))
  ).length;

  return (
    <div style={{ ...s.permWrap, ...(maxHeight ? { maxHeight, overflowY: 'auto' } : {}) }}>
      <div style={s.permToolbar}>
        <span style={s.permCount}>{selectedCount} of {ALL_PAGE_PATHS.length} pages enabled</span>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" style={s.quickBtn} onClick={() => onChange([...ALL_PAGE_PATHS])}>
            Select All
          </button>
          <button type="button" style={s.quickBtn} onClick={() => onChange(['/admin-orders'])}>
            Only Admin Orders
          </button>
        </div>
      </div>

      {ASSIGNABLE_ADMIN_SECTIONS.map((sec) => (
        <div key={sec.title} style={s.permSection}>
          <div style={s.permSectionTitle}>{sec.title}</div>
          <div style={s.permList}>
            {sec.items.map((item) => {
              const checked = isParentChecked(item);
              const partial = isParentPartial(item);
              const hasSubs = Boolean(item.subPages && item.subPages.length > 0);
              const isOpen = hasSubs && (expanded[item.path] !== undefined ? expanded[item.path] : partial);
              const subCount = hasSubs
                ? item.subPages.filter((sp) => isSubChecked(item, sp.id)).length
                : 0;
              return (
                <div
                  key={item.path}
                  style={{
                    ...s.permCard,
                    borderColor: checked || partial ? '#1b656e' : '#dbecef',
                    background: checked || partial ? '#f2fafb' : '#ffffff',
                  }}
                >
                  <div style={s.permCardHead}>
                    <label style={s.permParentLabel}>
                      <input
                        type="checkbox"
                        checked={checked}
                        ref={(el) => { if (el) el.indeterminate = partial; }}
                        onChange={() => toggleParent(item)}
                        style={s.checkbox}
                      />
                      <AppIcon name={item.icon} size={15} style={{ color: '#154d55', flexShrink: 0 }} />
                      <span style={{ fontSize: '13.5px', fontWeight: checked || partial ? 700 : 500, color: '#0e3b43' }}>
                        {item.label}
                      </span>
                    </label>
                    {hasSubs && (
                      <button
                        type="button"
                        style={s.subToggleBtn}
                        onClick={() => setExpanded((prev) => ({ ...prev, [item.path]: !isOpen }))}
                      >
                        {subCount}/{item.subPages.length} sub-pages {isOpen ? '▴' : '▾'}
                      </button>
                    )}
                  </div>
                  {hasSubs && isOpen && (
                    <div style={s.subGrid}>
                      {item.subPages.map((sp) => {
                        const spChecked = isSubChecked(item, sp.id);
                        return (
                          <label
                            key={sp.id}
                            style={{
                              ...s.subItem,
                              background: spChecked ? '#dff1f3' : '#ffffff',
                              borderColor: spChecked ? '#1b656e' : '#d5e8eb',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={spChecked}
                              onChange={() => toggleSub(item, sp.id)}
                              style={s.subCheckbox}
                            />
                            <span style={{ fontSize: '12.5px', fontWeight: spChecked ? 700 : 500, color: '#0e3b43' }}>
                              {sp.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function RoleManagement() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('accounts'); // 'accounts' | 'create'
  const [users, setUsers] = useState([]);
  const [roleRows, setRoleRows] = useState([
    { id: null, name: 'Admin' },
    { id: null, name: 'Manager' },
    { id: null, name: 'Employee' },
    { id: null, name: 'Chef' },
  ]);
  const roleOptions = roleRows.map((r) => r.name);
  const [loading, setLoading] = useState(true);

  // Create Admin form
  const [roleLabel, setRoleLabel] = useState('Admin');
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [allowedPages, setAllowedPages] = useState(['/admin-orders']);
  const [submitting, setSubmitting] = useState(false);

  // Edit Access modal
  const [editUser, setEditUser] = useState(null);
  const [editRoleLabel, setEditRoleLabel] = useState('Admin');
  const [editPages, setEditPages] = useState(['/admin-orders']);
  const [savingPages, setSavingPages] = useState(false);

  // Remove Admin confirmation modal
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [deletingUser, setDeletingUser] = useState(false);

  // Change Password modal (Super Admin can change self & any admin password without OTP)
  const [passwordTargetUser, setPasswordTargetUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  })();
  const isSuperAdmin = Boolean(
    currentUser?.role === 'admin' && (
      currentUser?.is_super_admin === true ||
      Number(currentUser?.id) === 24 ||
      String(currentUser?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );

  const loadAdmins = useCallback(() => {
    if (!isSuperAdmin) { setLoading(false); return; }
    setLoading(true);
    API.get('/customers/admins')
      .then((res) => setUsers(res.data || []))
      .catch((err) => toast.error(err.response?.data?.message || 'Could not load role accounts'))
      .finally(() => setLoading(false));
  }, [isSuperAdmin]);

  const loadRoles = useCallback(() => {
    if (!isSuperAdmin) return;
    API.get('/customers/admin-roles')
      .then((res) => {
        const rows = Array.isArray(res.data) ? res.data.filter((r) => r && r.name) : [];
        if (rows.length > 0) setRoleRows(rows);
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  const handleDeleteRole = async (roleObj) => {
    if (!roleObj?.id || String(roleObj.name).toLowerCase() === 'admin') return;
    try {
      await API.delete(`/customers/admin-roles/${roleObj.id}`);
      toast.success(`Removed role "${roleObj.name}" from dropdown`);
      if (roleLabel.toLowerCase() === roleObj.name.toLowerCase()) setRoleLabel('Admin');
      loadRoles();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete role');
    }
  };

  useEffect(() => {
    loadAdmins();
    loadRoles();
  }, [loadAdmins, loadRoles]);

  // Close open modals on Escape key (unless a save/delete request is in flight).
  useEffect(() => {
    if (!editUser && !passwordTargetUser && !deleteTargetUser) return;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (editUser && !savingPages) setEditUser(null);
      else if (passwordTargetUser && !savingPassword) setPasswordTargetUser(null);
      else if (deleteTargetUser && !deletingUser) setDeleteTargetUser(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editUser, savingPages, passwordTargetUser, savingPassword, deleteTargetUser, deletingUser]);

  const handleSaveNewRole = async (rawName) => {
    const clean = String(rawName || '').trim();
    if (!clean || savingRole) return;
    setSavingRole(true);
    try {
      await API.post('/customers/admin-roles', { name: clean });
      setRoleLabel(clean);
      setRoleMenuOpen(false);
      toast.success(`Role "${clean}" saved to dropdown`);
      loadRoles();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save role');
    } finally {
      setSavingRole(false);
    }
  };

  const resetCreateForm = () => {
    setRoleLabel('Admin');
    setRoleMenuOpen(false);
    setName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setShowPassword(false);
    setAllowedPages(['/admin-orders']);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password) {
      return toast.error('Enter Name, Email, and Password');
    }
    if (password.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }
    setSubmitting(true);
    try {
      await API.post('/customers/admins', {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role: 'admin',
        role_label: roleLabel.trim() || 'Admin',
        allowed_pages: allowedPages,
      });
      toast.success(`${roleLabel.trim() || 'Admin'} account created for ${name.trim()}`);
      resetCreateForm();
      setActiveTab('accounts');
      loadAdmins();
      loadRoles();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (u) => {
    setDeleteTargetUser(u);
  };

  const confirmDeleteUser = async () => {
    if (!deleteTargetUser || deletingUser) return;
    const u = deleteTargetUser;
    setDeletingUser(true);
    try {
      await API.delete(`/customers/admins/${u.id}`);
      toast.success(`Admin account "${u.name}" removed`);
      setDeleteTargetUser(null);
      loadAdmins();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove account');
    } finally {
      setDeletingUser(false);
    }
  };

  const openChangePassword = (u) => {
    setPasswordTargetUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (!passwordTargetUser || savingPassword) return;
    if (newPassword.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }
    if (newPassword !== confirmPassword) {
      return toast.error('Passwords do not match');
    }
    setSavingPassword(true);
    try {
      await API.patch(`/customers/admins/${passwordTargetUser.id}/password`, {
        new_password: newPassword,
      });
      toast.success(`Password updated for "${passwordTargetUser.name}"`);
      setPasswordTargetUser(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update password');
    } finally {
      setSavingPassword(false);
    }
  };

  const openEditAccess = (u) => {
    const pages = Array.isArray(u.allowed_pages) && u.allowed_pages.length > 0
      ? u.allowed_pages
      : ['/admin-orders'];
    setEditRoleLabel(u.role_label || 'Admin');
    setEditPages(pages);
    setEditUser(u);
  };

  const saveEditAccess = async () => {
    if (!editUser || savingPages) return;
    if (editPages.length === 0) return toast.error('Select at least one page');
    setSavingPages(true);
    try {
      await API.patch(`/customers/admins/${editUser.id}/pages`, {
        allowed_pages: editPages,
        role_label: editRoleLabel.trim() || 'Admin',
      });
      toast.success(`Updated role & page access for ${editUser.name}`);
      setEditUser(null);
      loadAdmins();
      loadRoles();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update permissions');
    } finally {
      setSavingPages(false);
    }
  };

  const superCount = users.filter((u) => u.is_super_admin).length;
  const restrictedCount = users.length - superCount;

  return (
    <AdminShell
      title="Role & Admin Provisioning"
      subtitle="Control admin accounts and exact page / sub-page access"
      flush
    >
      <div style={s.body}>
        {!isSuperAdmin ? (
          <div style={{ ...s.card, maxWidth: '520px', margin: '40px auto', textAlign: 'center' }}>
            <h2 style={s.cardTitle}>Super Admin Access Required</h2>
            <p style={s.muted}>Only the Super Admin (admin@pavincafeteria.com) can access Role Management.</p>
            <button type="button" style={{ ...s.primaryBtn, width: 'auto', padding: '10px 20px', marginTop: '14px' }} onClick={() => navigate('/admin')}>
              ← Back to Admin
            </button>
          </div>
        ) : (
          <>
            {/* KPI Summary Row */}
            <div style={s.kpiGrid}>
              <div style={s.kpiCardAccent}>
                <span style={s.kpiLabelLight}>Total Admin Accounts</span>
                <span style={s.kpiValueLight}>{users.length}</span>
                <span style={s.kpiSubLight}>Active staff logins</span>
              </div>
              <div style={s.kpiCard}>
                <span style={s.kpiLabel}>Super Admins</span>
                <span style={s.kpiValue}>{superCount}</span>
                <span style={s.kpiSub}>Full access to every page</span>
              </div>
              <div style={s.kpiCard}>
                <span style={s.kpiLabel}>Custom-Access Admins</span>
                <span style={s.kpiValue}>{restrictedCount}</span>
                <span style={s.kpiSub}>Controlled by page &amp; tab checklist</span>
              </div>
            </div>

            {/* Clean Tab Toolbar */}
            <div style={s.toolbar}>
              <div style={s.tabGroup}>
                <button
                  type="button"
                  style={activeTab === 'accounts' ? s.tabActive : s.tab}
                  onClick={() => setActiveTab('accounts')}
                >
                  <AppIcon name="shield" size={15} />
                  <span>Admin Accounts ({users.length})</span>
                </button>
                <button
                  type="button"
                  style={activeTab === 'create' ? s.tabActive : s.tab}
                  onClick={() => setActiveTab('create')}
                >
                  <AppIcon name="plus" size={15} />
                  <span>Create Admin</span>
                </button>
              </div>
              {activeTab === 'accounts' && (
                <button
                  type="button"
                  style={{ ...s.primaryBtn, width: 'auto', padding: '9px 16px' }}
                  onClick={() => setActiveTab('create')}
                >
                  <AppIcon name="plus" size={14} style={{ marginRight: 6 }} />
                  New Admin
                </button>
              )}
            </div>

            {/* TAB 1: Active Admin Accounts */}
            {activeTab === 'accounts' && (
              <div style={s.card}>
                <div style={s.sectionHead}>
                  <div>
                    <h2 style={s.cardTitle}>Active Admin Accounts</h2>
                    <p style={s.sectionSub}>Click <strong>Edit Access</strong> on any admin to grant or remove pages and sub-pages.</p>
                  </div>
                </div>
                {loading ? (
                  <p style={s.muted}>Loading accounts...</p>
                ) : users.length === 0 ? (
                  <p style={s.muted}>No admin accounts found.</p>
                ) : (
                  <div style={s.list}>
                    {users.map((u) => {
                      const isSelf = Number(u.id) === Number(currentUser.id);
                      const userPages = Array.isArray(u.allowed_pages) && u.allowed_pages.length > 0
                        ? u.allowed_pages
                        : ['/admin-orders'];
                      return (
                        <div key={u.id} style={s.userRow}>
                          <div style={s.avatar}>
                            {(u.name || 'A').trim().charAt(0).toUpperCase()}
                          </div>
                          <div style={{ flex: 1, minWidth: 220 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ color: '#0e3b43', fontSize: '15.5px' }}>{u.name}</strong>
                              <span style={s.roleBadge}>{u.role_label || 'Admin'}</span>
                              {u.is_super_admin && (
                                <span style={s.superTag}>
                                  <AppIcon name="star" size={12} style={{ marginRight: 4 }} />
                                  Super Admin
                                </span>
                              )}
                              {isSelf && <span style={s.youTag}>You</span>}
                            </div>
                            <div style={s.userMeta}>
                              {u.email}{u.phone ? ` · ${u.phone}` : ''}
                            </div>
                            <div style={s.pageChipWrap}>
                              {u.is_super_admin ? (
                                <span style={{ ...s.pageChip, background: '#fef3c7', color: '#92400e', borderColor: '#f59e0b' }}>
                                  All Pages &amp; Sub-Pages (Full Access)
                                </span>
                              ) : (
                                formatPermissionChips(userPages).map((label) => (
                                  <span key={label} style={s.pageChip}>{label}</span>
                                ))
                              )}
                            </div>
                          </div>
                          <div style={s.rowActions}>
                            <button type="button" style={s.pwBtn} onClick={() => openChangePassword(u)}>
                              <AppIcon name="key" size={13} style={{ marginRight: 5 }} />
                              Change Password
                            </button>
                            {!isSelf && !u.is_super_admin && (
                              <>
                                <button type="button" style={s.editBtn} onClick={() => openEditAccess(u)}>
                                  <AppIcon name="edit" size={13} style={{ marginRight: 5 }} />
                                  Edit Access
                                </button>
                                <button type="button" style={s.removeBtn} onClick={() => handleDelete(u)}>
                                  <AppIcon name="trash" size={13} style={{ marginRight: 5 }} />
                                  Remove
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Create Admin (Clean 2-Step Side-by-Side) */}
            {activeTab === 'create' && (
              <form onSubmit={handleCreate}>
                <div style={s.createGrid}>
                  {/* Step 1: Account Details */}
                  <div style={s.card}>
                    <div style={s.stepHeader}>
                      <span style={s.stepNum}>1</span>
                      <div>
                        <h2 style={{ ...s.cardTitle, margin: 0 }}>Account Details</h2>
                        <p style={s.sectionSub}>Login credentials and role title.</p>
                      </div>
                    </div>

                    <label style={s.label}>Role (Type or Select) *</label>
                    <div style={{ position: 'relative' }}>
                      <div style={{ position: 'relative' }}>
                        <input
                          style={{ ...s.input, paddingRight: '38px' }}
                          placeholder="Type e.g. Manager, Chef, Employee..."
                          value={roleLabel}
                          onFocus={() => setRoleMenuOpen(true)}
                          onBlur={() => setTimeout(() => setRoleMenuOpen(false), 180)}
                          onChange={(e) => {
                            setRoleLabel(e.target.value);
                            setRoleMenuOpen(true);
                          }}
                          required
                        />
                        <button
                          type="button"
                          aria-label="Toggle role dropdown"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setRoleMenuOpen((prev) => !prev);
                          }}
                          style={s.comboCaret}
                        >
                          ▾
                        </button>
                      </div>
                      {roleMenuOpen && (() => {
                        const q = roleLabel.trim().toLowerCase();
                        const exactExists = roleOptions.some((r) => r.toLowerCase() === q);
                        const filtered = q
                          ? roleRows.filter((r) => r.name.toLowerCase().includes(q))
                          : roleRows;
                        return (
                          <div style={s.comboMenu}>
                            {filtered.map((opt) => (
                              <div
                                key={opt.id || opt.name}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  borderRadius: '7px',
                                  background: opt.name.toLowerCase() === q ? '#e6f4f5' : '#fff',
                                }}
                              >
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setRoleLabel(opt.name);
                                    setRoleMenuOpen(false);
                                  }}
                                  style={{
                                    ...s.comboOption,
                                    flex: 1,
                                    background: 'transparent',
                                    fontWeight: opt.name.toLowerCase() === q ? 700 : 500,
                                  }}
                                >
                                  {opt.name}
                                </button>
                                {opt.id && opt.name.toLowerCase() !== 'admin' && (
                                  <button
                                    type="button"
                                    title={`Delete "${opt.name}" from dropdown`}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleDeleteRole(opt);
                                    }}
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      color: '#b91c1c',
                                      cursor: 'pointer',
                                      padding: '6px 10px',
                                      fontSize: '13px',
                                      fontWeight: 700,
                                    }}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            ))}
                            {q && !exactExists && (
                              <button
                                type="button"
                                disabled={savingRole}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSaveNewRole(roleLabel.trim());
                                }}
                                style={s.comboAddNew}
                              >
                                + Save &ldquo;{roleLabel.trim()}&rdquo; to dropdown
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <label style={s.label}>Full Name *</label>
                    <input
                      style={s.input}
                      placeholder="e.g. Suresh Kumar"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />

                    <label style={s.label}>Email Address *</label>
                    <input
                      type="email"
                      style={s.input}
                      placeholder="admin@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />

                    <label style={s.label}>Phone (Optional)</label>
                    <input
                      style={s.input}
                      placeholder="10-digit mobile"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />

                    <label style={s.label}>Password *</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        style={{ ...s.input, paddingRight: '64px' }}
                        placeholder="Minimum 6 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        minLength={6}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        style={s.togglePwBtn}
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>

                    <div style={s.infoBox}>
                      <strong>Note:</strong> Role Management (<code>/roles</code>) always stays restricted to Super Admin accounts.
                    </div>
                  </div>

                  {/* Step 2: Page & Sub-Page Access */}
                  <div style={s.card}>
                    <div style={s.stepHeader}>
                      <span style={s.stepNum}>2</span>
                      <div>
                        <h2 style={{ ...s.cardTitle, margin: 0 }}>Page &amp; Sub-Page Access</h2>
                        <p style={s.sectionSub}>Pick which pages and tabs this admin can open. You can change this anytime.</p>
                      </div>
                    </div>
                    <PageChecklist selected={allowedPages} onChange={setAllowedPages} />
                  </div>
                </div>

                <div style={s.formFooter}>
                  <button
                    type="button"
                    style={s.cancelBtn}
                    onClick={() => { resetCreateForm(); setActiveTab('accounts'); }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{ ...s.primaryBtn, width: 'auto', padding: '12px 26px', opacity: submitting ? 0.65 : 1 }}
                  >
                    {submitting ? 'Creating...' : 'Create Admin Account'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>

      {/* Edit Page Access Modal */}
      {editUser && (
        <div
          role="dialog"
          aria-modal="true"
          style={s.modalOverlay}
          onClick={() => { if (!savingPages) setEditUser(null); }}
        >
          <div style={s.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={s.modalHeader}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0e3b43' }}>
                  Edit Page Access — {editUser.name}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#4c757d' }}>{editUser.email}</p>
              </div>
              <button
                type="button"
                style={s.modalClose}
                disabled={savingPages}
                onClick={() => setEditUser(null)}
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
            <label style={{ ...s.label, marginTop: 0 }}>Role Title</label>
            <input
              list="edit-role-options"
              style={{ ...s.input, marginBottom: '12px' }}
              value={editRoleLabel}
              onChange={(e) => setEditRoleLabel(e.target.value)}
              placeholder="e.g. Manager, Employee, Chef..."
            />
            <datalist id="edit-role-options">
              {roleOptions.map((r) => <option key={r} value={r} />)}
            </datalist>
            <PageChecklist selected={editPages} onChange={setEditPages} maxHeight="380px" />
            <p style={{ margin: '10px 0 0', fontSize: '12px', color: '#4c757d' }}>
              Changes take effect immediately on the backend and auto-sync on the admin&apos;s next page load or focus.
            </p>
            <div style={s.modalActions}>
              <button type="button" style={s.cancelBtn} disabled={savingPages} onClick={() => setEditUser(null)}>
                Cancel
              </button>
              <button
                type="button"
                style={{ ...s.primaryBtn, width: 'auto', padding: '10px 22px' }}
                disabled={savingPages}
                onClick={saveEditAccess}
              >
                {savingPages ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Change Password Modal (No OTP — Super Admin only) */}
      {passwordTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-pw-title"
          style={s.modalOverlay}
          onClick={() => { if (!savingPassword) setPasswordTargetUser(null); }}
        >
          <form
            style={{ ...s.modalCard, maxWidth: '440px' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSavePassword}
          >
            <div style={s.modalHeader}>
              <div>
                <h3 id="role-pw-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0e3b43' }}>
                  Change Password — {passwordTargetUser.name}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#4c757d' }}>
                  {passwordTargetUser.email}{passwordTargetUser.is_super_admin ? ' · Super Admin' : ''}
                </p>
              </div>
              <button
                type="button"
                style={s.modalClose}
                disabled={savingPassword}
                onClick={() => setPasswordTargetUser(null)}
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>

            <label style={{ ...s.label, marginTop: 4 }}>New Password *</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showNewPassword ? 'text' : 'password'}
                style={{ ...s.input, paddingRight: '64px' }}
                placeholder="Minimum 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                style={s.togglePwBtn}
              >
                {showNewPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            <label style={s.label}>Confirm New Password *</label>
            <input
              type={showNewPassword ? 'text' : 'password'}
              style={s.input}
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={6}
              required
            />

            <p style={{ margin: '10px 0 0', fontSize: '12px', color: '#4c757d' }}>
              No OTP required. The new password works immediately on the next login.
            </p>

            <div style={s.modalActions}>
              <button
                type="button"
                style={s.cancelBtn}
                disabled={savingPassword}
                onClick={() => setPasswordTargetUser(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPassword}
                style={{ ...s.primaryBtn, width: 'auto', padding: '10px 20px', opacity: savingPassword ? 0.7 : 1 }}
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Admin Confirmation Modal */}
      {deleteTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-delete-title"
          style={s.modalOverlay}
          onClick={() => { if (!deletingUser) setDeleteTargetUser(null); }}
        >
          <div style={{ ...s.modalCard, maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
            <div style={s.modalHeader}>
              <div>
                <h3 id="role-delete-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0e3b43' }}>
                  Remove Admin Account
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#4c757d' }}>{deleteTargetUser.email}</p>
              </div>
              <button
                type="button"
                style={s.modalClose}
                disabled={deletingUser}
                onClick={() => setDeleteTargetUser(null)}
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 18px', color: '#395b62', fontSize: '14px', lineHeight: 1.55 }}>
              Remove ADMIN account <strong>&ldquo;{deleteTargetUser.name}&rdquo;</strong>? They will immediately lose access.
            </p>
            <div style={s.modalActions}>
              <button
                type="button"
                style={s.cancelBtn}
                disabled={deletingUser}
                onClick={() => setDeleteTargetUser(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={confirmDeleteUser}
                style={{
                  ...s.primaryBtn,
                  width: 'auto',
                  padding: '10px 20px',
                  background: '#c62828',
                  opacity: deletingUser ? 0.7 : 1,
                }}
              >
                {deletingUser ? 'Removing...' : 'Remove Admin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

const s = {
  body: { padding: '22px 24px 36px', maxWidth: '1240px', margin: '0 auto' },
  kpiGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '18px' },
  kpiCardAccent: {
    background: 'linear-gradient(145deg, #0b2d33 0%, #154d55 60%, #237882 100%)',
    borderRadius: '16px',
    padding: '16px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    color: '#fff',
    boxShadow: '0 6px 18px rgba(11,45,51,0.14)',
  },
  kpiCard: {
    background: '#fff',
    border: '1px solid #d5e8eb',
    borderRadius: '16px',
    padding: '16px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    boxShadow: '0 4px 14px rgba(14,59,67,0.05)',
  },
  kpiLabelLight: { fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#b7e4ea' },
  kpiValueLight: { fontSize: '24px', fontWeight: 800, color: '#fff', lineHeight: 1.15 },
  kpiSubLight: { fontSize: '12px', color: '#cde6ea' },
  kpiLabel: { fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#54757c' },
  kpiValue: { fontSize: '24px', fontWeight: 800, color: '#0e3b43', lineHeight: 1.15 },
  kpiSub: { fontSize: '12px', color: '#5f8087' },

  toolbar: {
    background: '#fff',
    border: '1px solid #d5e8eb',
    borderRadius: '14px',
    padding: '10px 14px',
    marginBottom: '16px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px',
    boxShadow: '0 4px 14px rgba(14,59,67,0.05)',
  },
  tabGroup: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    padding: '9px 15px',
    borderRadius: '10px',
    border: '1px solid transparent',
    background: '#f2f8f9',
    color: '#216770',
    fontSize: '13.5px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  tabActive: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    padding: '9px 15px',
    borderRadius: '10px',
    border: '1px solid #154d55',
    background: '#154d55',
    color: '#ffffff',
    fontSize: '13.5px',
    fontWeight: 700,
    cursor: 'pointer',
  },

  card: {
    background: '#ffffff',
    border: '1px solid #d5e8eb',
    borderRadius: '16px',
    padding: '22px',
    boxShadow: '0 6px 18px rgba(11,45,51,0.05)',
  },
  sectionHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' },
  sectionSub: { margin: '3px 0 0', fontSize: '13px', color: '#5f8087' },
  cardTitle: { margin: '0 0 2px', fontSize: '17px', fontWeight: 800, color: '#0e3b43' },

  list: { display: 'flex', flexDirection: 'column', gap: '12px' },
  userRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '14px',
    flexWrap: 'wrap',
    padding: '16px',
    background: '#f8fbfc',
    borderRadius: '14px',
    border: '1px solid #d5e8eb',
  },
  avatar: {
    width: '42px',
    height: '42px',
    borderRadius: '12px',
    background: 'linear-gradient(135deg, #154d55, #2a8791)',
    color: '#fff',
    fontWeight: 800,
    fontSize: '17px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  userMeta: { fontSize: '13px', color: '#4c757d', marginTop: '3px' },
  roleBadge: { padding: '2px 9px', borderRadius: '999px', background: '#154d55', color: '#fff', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase' },
  youTag: { padding: '2px 8px', borderRadius: '999px', background: '#d6ecf4', color: '#0e3b43', fontSize: '11px', fontWeight: 700 },
  superTag: { display: 'inline-flex', alignItems: 'center', padding: '2px 9px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', border: '1px solid #f59e0b', fontSize: '11px', fontWeight: 700 },
  pageChipWrap: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '9px' },
  pageChip: { padding: '3px 10px', borderRadius: '999px', background: '#e6f4f5', color: '#154d55', border: '1px solid #c3e1e5', fontSize: '11.5px', fontWeight: 600 },
  rowActions: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' },
  pwBtn: { display: 'inline-flex', alignItems: 'center', padding: '8px 13px', background: '#fef9e7', color: '#8a5a00', border: '1px solid #f0d08a', borderRadius: '9px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' },
  editBtn: { display: 'inline-flex', alignItems: 'center', padding: '8px 13px', background: '#e6f4f5', color: '#154d55', border: '1px solid #9ccfd5', borderRadius: '9px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' },
  removeBtn: { display: 'inline-flex', alignItems: 'center', padding: '8px 13px', background: '#fff5f5', color: '#c62828', border: '1px solid #ffcdd2', borderRadius: '9px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' },

  createGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '18px', alignItems: 'start' },
  stepHeader: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #e4f0f2' },
  stepNum: {
    width: '30px',
    height: '30px',
    borderRadius: '10px',
    background: '#154d55',
    color: '#fff',
    fontSize: '14px',
    fontWeight: 800,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  label: { display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#154d55', marginBottom: '6px', marginTop: '12px', textTransform: 'uppercase', letterSpacing: '0.04em' },
  input: { width: '100%', padding: '11px 13px', border: '1.5px solid #cde2e6', borderRadius: '10px', fontSize: '14px', color: '#0e3b43', boxSizing: 'border-box', background: '#fbfefe' },
  togglePwBtn: { position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#1b656e', fontWeight: 700, fontSize: '12px', cursor: 'pointer' },
  comboCaret: { position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#154d55', fontSize: '16px', cursor: 'pointer', padding: '4px 6px' },
  comboMenu: { position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: '#fff', border: '1.5px solid #b5dce0', borderRadius: '10px', boxShadow: '0 12px 28px rgba(11,45,51,0.14)', zIndex: 40, maxHeight: '220px', overflowY: 'auto', padding: '4px' },
  comboOption: { width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', borderRadius: '7px', fontSize: '13.5px', color: '#0e3b43', cursor: 'pointer', display: 'block' },
  comboAddNew: { width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', borderTop: '1px dashed #c8e2e6', marginTop: '4px', background: '#f2fafb', borderRadius: '0 0 7px 7px', fontSize: '13px', fontWeight: 700, color: '#154d55', cursor: 'pointer', display: 'block' },
  infoBox: { marginTop: '16px', padding: '11px 13px', borderRadius: '10px', background: '#f2fafb', border: '1px solid #cce3e7', fontSize: '12.5px', color: '#275960', lineHeight: 1.5 },
  formFooter: { display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px', padding: '14px 18px', background: '#fff', border: '1px solid #d5e8eb', borderRadius: '14px' },
  primaryBtn: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', padding: '12px', background: 'linear-gradient(135deg, #154d55 0%, #26818b 100%)', color: '#fff', border: 'none', borderRadius: '10px', fontSize: '14px', fontWeight: 700, cursor: 'pointer' },
  cancelBtn: { padding: '11px 20px', borderRadius: '10px', border: '1px solid #c6dfe3', background: '#fff', color: '#154d55', fontSize: '13.5px', fontWeight: 700, cursor: 'pointer' },

  permWrap: { background: '#f8fbfc', border: '1px solid #d5e8eb', borderRadius: '12px', padding: '14px' },
  permToolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid #dcecef' },
  permCount: { fontSize: '12.5px', fontWeight: 700, color: '#154d55' },
  quickBtn: { background: '#e6f4f5', border: '1px solid #b5dce0', color: '#154d55', fontSize: '12px', fontWeight: 700, cursor: 'pointer', padding: '5px 10px', borderRadius: '8px' },
  permSection: { marginBottom: '12px' },
  permSectionTitle: { fontSize: '11px', fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#5f8087', marginBottom: '7px' },
  permList: { display: 'flex', flexDirection: 'column', gap: '7px' },
  permCard: { border: '1px solid #dbecef', borderRadius: '10px', padding: '9px 12px' },
  permCardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  permParentLabel: { display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' },
  checkbox: { accentColor: '#154d55', width: 16, height: 16, cursor: 'pointer' },
  subCheckbox: { accentColor: '#154d55', width: 14, height: 14, cursor: 'pointer' },
  subToggleBtn: { background: '#e6f4f5', border: '1px solid #c3e1e5', borderRadius: '7px', color: '#154d55', fontSize: '11.5px', fontWeight: 700, padding: '4px 9px', cursor: 'pointer' },
  subGrid: { display: 'flex', flexWrap: 'wrap', gap: '7px', marginTop: '9px', paddingTop: '9px', borderTop: '1px dashed #c8e2e6' },
  subItem: { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 10px', borderRadius: '8px', border: '1px solid #d5e8eb', cursor: 'pointer', userSelect: 'none' },

  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(9,36,41,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: '18px' },
  modalCard: { background: '#ffffff', borderRadius: '18px', padding: '24px', width: '100%', maxWidth: '620px', boxShadow: '0 24px 60px rgba(9,36,41,0.28)', border: '1px solid #d5e8eb' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px' },
  modalClose: { background: '#f1f7f8', border: '1px solid #d5e8eb', borderRadius: '8px', width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#395b62' },
  modalActions: { display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' },
  muted: { color: '#4c757d', fontSize: '14px' },
};
