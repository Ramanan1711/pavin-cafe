import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Modal,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import API from '../api';
import { Colors } from '../colors';
import {
  getUser,
  isSuperAdminUser,
  ASSIGNABLE_ADMIN_SECTIONS,
  ASSIGNABLE_ADMIN_PAGES,
} from '../session';
import AdminShell from '../components/AdminShell';

const ALL_PAGE_PATHS = ASSIGNABLE_ADMIN_PAGES.map((p) => p.path);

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

function PageChecklist({ selected, onChange }) {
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
        Toast.show({ type: 'error', text1: 'Keep at least one page', text2: 'An admin must have access to at least one page.' });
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
      Toast.show({ type: 'error', text1: 'Keep at least one page', text2: 'An admin must have access to at least one page.' });
      return;
    }
    onChange(next);
  };

  const selectedCount = ASSIGNABLE_ADMIN_PAGES.filter(
    (p) => selected.includes(p.path) || (p.subPages && p.subPages.some((sp) => selected.includes(`${p.path}:${sp.id}`)))
  ).length;

  return (
    <View style={styles.permWrap}>
      <View style={styles.permToolbar}>
        <Text style={styles.permCount}>{selectedCount} of {ALL_PAGE_PATHS.length} pages</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity style={styles.quickBtn} onPress={() => onChange([...ALL_PAGE_PATHS])}>
            <Text style={styles.quickBtnText}>Select All</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.quickBtn} onPress={() => onChange(['/admin-orders'])}>
            <Text style={styles.quickBtnText}>Only Orders</Text>
          </TouchableOpacity>
        </View>
      </View>

      {ASSIGNABLE_ADMIN_SECTIONS.map((sec) => (
        <View key={sec.title} style={{ marginBottom: 10 }}>
          <Text style={styles.permSectionTitle}>{sec.title}</Text>
          {sec.items.map((item) => {
            const checked = isParentChecked(item);
            const partial = isParentPartial(item);
            const hasSubs = Boolean(item.subPages && item.subPages.length > 0);
            const isOpen = hasSubs && (expanded[item.path] !== undefined ? expanded[item.path] : partial);
            const subCount = hasSubs
              ? item.subPages.filter((sp) => isSubChecked(item, sp.id)).length
              : 0;
            return (
              <View
                key={item.path}
                style={[styles.permCard, (checked || partial) && styles.permCardActive]}
              >
                <View style={styles.permCardHead}>
                  <TouchableOpacity style={styles.permParentTouch} onPress={() => toggleParent(item)}>
                    <Ionicons
                      name={checked ? 'checkbox' : partial ? 'remove-circle' : 'square-outline'}
                      size={20}
                      color={checked || partial ? Colors.primary : '#7a9aa0'}
                    />
                    <Ionicons name={item.icon} size={15} color={Colors.primary} />
                    <Text style={[styles.permLabel, (checked || partial) && { fontWeight: '700' }]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                  {hasSubs && (
                    <TouchableOpacity
                      style={styles.subToggleBtn}
                      onPress={() => setExpanded((prev) => ({ ...prev, [item.path]: !isOpen }))}
                    >
                      <Text style={styles.subToggleText}>
                        {subCount}/{item.subPages.length} {isOpen ? '▴' : '▾'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {hasSubs && isOpen && (
                  <View style={styles.subWrap}>
                    {item.subPages.map((sp) => {
                      const spChecked = isSubChecked(item, sp.id);
                      return (
                        <TouchableOpacity
                          key={sp.id}
                          style={[styles.subChip, spChecked && styles.subChipActive]}
                          onPress={() => toggleSub(item, sp.id)}
                        >
                          <Ionicons
                            name={spChecked ? 'checkbox' : 'square-outline'}
                            size={15}
                            color={spChecked ? Colors.primary : '#7a9aa0'}
                          />
                          <Text style={[styles.subChipText, spChecked && { fontWeight: '700' }]}>
                            {sp.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export default function RoleManagementScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState('accounts'); // 'accounts' | 'create'
  const [currentUser, setCurrentUser] = useState({});
  const [users, setUsers] = useState([]);
  const [roleRows, setRoleRows] = useState([
    { id: null, name: 'Admin' },
    { id: null, name: 'Manager' },
    { id: null, name: 'Employee' },
    { id: null, name: 'Chef' },
  ]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Create form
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

  // Change Password modal (no OTP — Super Admin only)
  const [pwUser, setPwUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const me = await getUser();
      setCurrentUser(me || {});
      if (!isSuperAdminUser(me)) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const [adminsRes, rolesRes] = await Promise.all([
        API.get('/customers/admins'),
        API.get('/customers/admin-roles').catch(() => ({ data: [] })),
      ]);
      setUsers(Array.isArray(adminsRes.data) ? adminsRes.data : []);
      const rows = Array.isArray(rolesRes.data) ? rolesRes.data.filter((r) => r && r.name) : [];
      if (rows.length > 0) setRoleRows(rows);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Load Failed', text2: err.response?.data?.message || 'Could not load accounts' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveNewRole = async (rawName) => {
    const clean = String(rawName || '').trim();
    if (!clean || savingRole) return;
    setSavingRole(true);
    try {
      await API.post('/customers/admin-roles', { name: clean });
      setRoleLabel(clean);
      setRoleMenuOpen(false);
      Toast.show({ type: 'success', text1: 'Role Saved', text2: `"${clean}" added to dropdown.` });
      loadAll(true);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Save Failed', text2: err.response?.data?.message || 'Could not save role' });
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = (roleObj) => {
    if (!roleObj?.id || String(roleObj.name).toLowerCase() === 'admin') return;
    Alert.alert('Delete Role', `Remove "${roleObj.name}" from the dropdown?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/customers/admin-roles/${roleObj.id}`);
            if (roleLabel.toLowerCase() === roleObj.name.toLowerCase()) setRoleLabel('Admin');
            Toast.show({ type: 'success', text1: 'Role Removed', text2: `"${roleObj.name}" deleted.` });
            loadAll(true);
          } catch (err) {
            Toast.show({ type: 'error', text1: 'Error', text2: err.response?.data?.message || 'Could not delete role' });
          }
        },
      },
    ]);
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

  const handleCreate = async () => {
    if (!name.trim() || !email.trim() || !password) {
      return Toast.show({ type: 'error', text1: 'Missing Fields', text2: 'Enter Name, Email, and Password.' });
    }
    if (password.length < 6) {
      return Toast.show({ type: 'error', text1: 'Weak Password', text2: 'Password must be at least 6 characters.' });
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
      Toast.show({ type: 'success', text1: 'Account Created', text2: `${roleLabel.trim() || 'Admin'} account created for ${name.trim()}.` });
      resetCreateForm();
      setActiveTab('accounts');
      loadAll(true);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Create Failed', text2: err.response?.data?.message || 'Could not create account' });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditAccess = (u) => {
    setEditRoleLabel(u.role_label || 'Admin');
    setEditPages(Array.isArray(u.allowed_pages) && u.allowed_pages.length > 0 ? u.allowed_pages : ['/admin-orders']);
    setEditUser(u);
  };

  const saveEditAccess = async () => {
    if (!editUser || savingPages) return;
    setSavingPages(true);
    try {
      await API.patch(`/customers/admins/${editUser.id}/pages`, {
        allowed_pages: editPages,
        role_label: editRoleLabel.trim() || 'Admin',
      });
      Toast.show({ type: 'success', text1: 'Permissions Updated', text2: `Updated access for ${editUser.name}.` });
      setEditUser(null);
      loadAll(true);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Update Failed', text2: err.response?.data?.message || 'Could not update access' });
    } finally {
      setSavingPages(false);
    }
  };

  const openChangePassword = (u) => {
    setPwUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPw(false);
  };

  const savePassword = async () => {
    if (!pwUser || savingPw) return;
    if (newPassword.length < 6) {
      return Toast.show({ type: 'error', text1: 'Too Short', text2: 'Password must be at least 6 characters.' });
    }
    if (newPassword !== confirmPassword) {
      return Toast.show({ type: 'error', text1: 'Mismatch', text2: 'Passwords do not match.' });
    }
    setSavingPw(true);
    try {
      await API.patch(`/customers/admins/${pwUser.id}/password`, { new_password: newPassword });
      Toast.show({ type: 'success', text1: 'Password Updated', text2: `Updated password for "${pwUser.name}".` });
      setPwUser(null);
    } catch (err) {
      Toast.show({ type: 'error', text1: 'Update Failed', text2: err.response?.data?.message || 'Could not update password' });
    } finally {
      setSavingPw(false);
    }
  };

  const confirmRemove = (u) => {
    Alert.alert('Remove Admin Account', `Remove "${u.name}" (${u.email})? They will immediately lose access.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.delete(`/customers/admins/${u.id}`);
            Toast.show({ type: 'success', text1: 'Admin Removed', text2: `"${u.name}" has been removed.` });
            loadAll(true);
          } catch (err) {
            Toast.show({ type: 'error', text1: 'Remove Failed', text2: err.response?.data?.message || 'Could not remove account' });
          }
        },
      },
    ]);
  };

  const superCount = users.filter((u) => u.is_super_admin).length;
  const restrictedCount = users.length - superCount;
  const isSuperAdmin = isSuperAdminUser(currentUser);

  const qRole = roleLabel.trim().toLowerCase();
  const exactRoleExists = roleRows.some((r) => r.name.toLowerCase() === qRole);
  const filteredRoles = qRole ? roleRows.filter((r) => r.name.toLowerCase().includes(qRole)) : roleRows;

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="RoleManagement"
      title="Role Management"
      subtitle="Accounts, custom roles & page access"
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAll(true)} colors={[Colors.primary]} />}
        keyboardShouldPersistTaps="handled"
      >
        {!isSuperAdmin && !loading ? (
          <View style={styles.emptyBox}>
            <Ionicons name="lock-closed-outline" size={28} color={Colors.primary} />
            <Text style={[styles.cardTitle, { marginTop: 8 }]}>Super Admin Required</Text>
            <Text style={styles.emptyText}>Only the Super Admin can manage roles and permissions.</Text>
          </View>
        ) : (
          <>
            {/* KPI Strip */}
            <View style={styles.kpiRow}>
              <View style={[styles.kpiCard, styles.kpiAccent]}>
                <Text style={styles.kpiLabelLight}>Total Admins</Text>
                <Text style={styles.kpiValueLight}>{users.length}</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Super Admins</Text>
                <Text style={styles.kpiValue}>{superCount}</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Custom Access</Text>
                <Text style={styles.kpiValue}>{restrictedCount}</Text>
              </View>
            </View>

            {/* 2-Tab Bar */}
            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'accounts' && styles.tabBtnActive]}
                onPress={() => setActiveTab('accounts')}
              >
                <Ionicons name="shield-checkmark-outline" size={15} color={activeTab === 'accounts' ? '#fff' : Colors.primary} />
                <Text style={[styles.tabText, activeTab === 'accounts' && styles.tabTextActive]}>
                  Accounts ({users.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'create' && styles.tabBtnActive]}
                onPress={() => setActiveTab('create')}
              >
                <Ionicons name="add-circle-outline" size={15} color={activeTab === 'create' ? '#fff' : Colors.primary} />
                <Text style={[styles.tabText, activeTab === 'create' && styles.tabTextActive]}>
                  Create Admin
                </Text>
              </TouchableOpacity>
            </View>

            {loading ? (
              <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 40 }} />
            ) : activeTab === 'accounts' ? (
              <View style={styles.section}>
                {users.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyText}>No admin accounts found.</Text>
                  </View>
                ) : (
                  users.map((u) => {
                    const isSelf = Number(u.id) === Number(currentUser.id);
                    const userPages = Array.isArray(u.allowed_pages) && u.allowed_pages.length > 0 ? u.allowed_pages : ['/admin-orders'];
                    return (
                      <View key={u.id} style={styles.card}>
                        <View style={styles.cardHead}>
                          <View style={styles.avatar}>
                            <Text style={styles.avatarText}>{(u.name || 'A').trim().charAt(0).toUpperCase()}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={styles.cardTitle}>{u.name}</Text>
                              <View style={styles.roleBadge}>
                                <Text style={styles.roleBadgeText}>{u.role_label || 'Admin'}</Text>
                              </View>
                              {u.is_super_admin && (
                                <View style={styles.superBadge}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                    <Ionicons name="star" size={10} color="#92400e" />
                                    <Text style={styles.superBadgeText}>Super</Text>
                                  </View>
                                </View>
                              )}
                              {isSelf && (
                                <View style={styles.youBadge}>
                                  <Text style={styles.youBadgeText}>You</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.cardMeta}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</Text>
                          </View>
                        </View>

                        <View style={styles.chipWrap}>
                          {u.is_super_admin ? (
                            <View style={[styles.pageChip, { backgroundColor: '#fef3c7', borderColor: '#f59e0b' }]}>
                              <Text style={[styles.pageChipText, { color: '#92400e' }]}>All Pages & Sub-Pages (Full Access)</Text>
                            </View>
                          ) : (
                            formatPermissionChips(userPages).map((label) => (
                              <View key={label} style={styles.pageChip}>
                                <Text style={styles.pageChipText}>{label}</Text>
                              </View>
                            ))
                          )}
                        </View>

                        <View style={styles.actionRow}>
                          <TouchableOpacity style={styles.pwBtn} onPress={() => openChangePassword(u)}>
                            <Ionicons name="key-outline" size={13} color="#8a5a00" />
                            <Text style={styles.pwBtnText}>Password</Text>
                          </TouchableOpacity>
                          {!isSelf && !u.is_super_admin && (
                            <>
                              <TouchableOpacity style={styles.editBtn} onPress={() => openEditAccess(u)}>
                                <Ionicons name="create-outline" size={13} color={Colors.primary} />
                                <Text style={styles.editBtnText}>Edit Access</Text>
                              </TouchableOpacity>
                              <TouchableOpacity style={styles.removeBtn} onPress={() => confirmRemove(u)}>
                                <Ionicons name="trash-outline" size={13} color="#c62828" />
                                <Text style={styles.removeBtnText}>Remove</Text>
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}
              </View>
            ) : (
              <View style={styles.section}>
                {/* Step 1: Account Details */}
                <View style={styles.card}>
                  <Text style={styles.stepTitle}>1 · Account Details</Text>

                  <Text style={styles.fieldLabel}>Role (Type or Select) *</Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                      value={roleLabel}
                      onFocus={() => setRoleMenuOpen(true)}
                      onChangeText={(v) => { setRoleLabel(v); setRoleMenuOpen(true); }}
                      placeholder="Manager, Chef, Employee..."
                    />
                    <TouchableOpacity
                      style={styles.dropBtn}
                      onPress={() => setRoleMenuOpen((v) => !v)}
                    >
                      <Ionicons name={roleMenuOpen ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.primary} />
                    </TouchableOpacity>
                  </View>

                  {roleMenuOpen && (
                    <View style={styles.comboBox}>
                      {filteredRoles.map((opt) => (
                        <View key={opt.id || opt.name} style={styles.comboRow}>
                          <TouchableOpacity
                            style={{ flex: 1, paddingVertical: 8 }}
                            onPress={() => { setRoleLabel(opt.name); setRoleMenuOpen(false); }}
                          >
                            <Text style={[styles.comboText, opt.name.toLowerCase() === qRole && { fontWeight: '800', color: Colors.primary }]}>
                              {opt.name}
                            </Text>
                          </TouchableOpacity>
                          {opt.id && opt.name.toLowerCase() !== 'admin' && (
                            <TouchableOpacity onPress={() => handleDeleteRole(opt)} style={{ padding: 6 }}>
                              <Ionicons name="close-circle" size={18} color="#c62828" />
                            </TouchableOpacity>
                          )}
                        </View>
                      ))}
                      {qRole && !exactRoleExists && (
                        <TouchableOpacity style={styles.comboAddBtn} disabled={savingRole} onPress={() => handleSaveNewRole(roleLabel)}>
                          <Text style={styles.comboAddText}>+ Save &ldquo;{roleLabel.trim()}&rdquo; to dropdown</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  <Text style={styles.fieldLabel}>Full Name *</Text>
                  <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Suresh Kumar" />

                  <Text style={styles.fieldLabel}>Email Address *</Text>
                  <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="admin@company.com" keyboardType="email-address" autoCapitalize="none" />

                  <Text style={styles.fieldLabel}>Phone (Optional)</Text>
                  <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="10-digit mobile" keyboardType="phone-pad" />

                  <Text style={styles.fieldLabel}>Password *</Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Minimum 6 characters"
                      secureTextEntry={!showPassword}
                    />
                    <TouchableOpacity style={styles.dropBtn} onPress={() => setShowPassword((v) => !v)}>
                      <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.primary} />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Step 2: Page & Sub-Page Access */}
                <View style={styles.card}>
                  <Text style={styles.stepTitle}>2 · Page & Sub-Page Access</Text>
                  <PageChecklist selected={allowedPages} onChange={setAllowedPages} />
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { flex: 1 }]}
                    onPress={() => { resetCreateForm(); setActiveTab('accounts'); }}
                  >
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 2 }, submitting && { opacity: 0.65 }]}
                    disabled={submitting}
                    onPress={handleCreate}
                  >
                    <Text style={styles.primaryBtnText}>{submitting ? 'Creating…' : 'Create Admin Account'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Edit Access Modal */}
      <Modal visible={Boolean(editUser)} animationType="slide" transparent onRequestClose={() => !savingPages && setEditUser(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Access — {editUser?.name}</Text>
            <Text style={[styles.cardMeta, { marginBottom: 10 }]}>{editUser?.email}</Text>
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Text style={[styles.fieldLabel, { marginTop: 0 }]}>Role Title</Text>
              <TextInput
                style={styles.input}
                value={editRoleLabel}
                onChangeText={setEditRoleLabel}
                placeholder="Manager, Chef, Employee..."
              />
              <PageChecklist selected={editPages} onChange={setEditPages} />
            </ScrollView>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} disabled={savingPages} onPress={() => setEditUser(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={savingPages} onPress={saveEditAccess}>
                <Text style={styles.primaryBtnText}>{savingPages ? 'Saving…' : 'Save Permissions'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal (No OTP) */}
      <Modal visible={Boolean(pwUser)} animationType="fade" transparent onRequestClose={() => !savingPw && setPwUser(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change Password — {pwUser?.name}</Text>
            <Text style={[styles.cardMeta, { marginBottom: 12 }]}>
              {pwUser?.email}{pwUser?.is_super_admin ? ' · Super Admin' : ''} · No OTP required
            </Text>
            <Text style={[styles.fieldLabel, { marginTop: 0 }]}>New Password *</Text>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Minimum 6 characters"
                secureTextEntry={!showNewPw}
              />
              <TouchableOpacity style={styles.dropBtn} onPress={() => setShowNewPw((v) => !v)}>
                <Ionicons name={showNewPw ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.primary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>Confirm New Password *</Text>
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter new password"
              secureTextEntry={!showNewPw}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.secondaryBtn} disabled={savingPw} onPress={() => setPwUser(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} disabled={savingPw} onPress={savePassword}>
                <Text style={styles.primaryBtnText}>{savingPw ? 'Updating…' : 'Update Password'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f8f9' },
  kpiRow: { flexDirection: 'row', gap: 8, padding: 12 },
  kpiCard: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#d5e8eb' },
  kpiAccent: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  kpiLabelLight: { fontSize: 10.5, fontWeight: '700', color: '#b7e4ea', textTransform: 'uppercase' },
  kpiValueLight: { fontSize: 22, fontWeight: '800', color: '#fff', marginTop: 2 },
  kpiLabel: { fontSize: 10.5, fontWeight: '700', color: '#5f8087', textTransform: 'uppercase' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: '#0d3f46', marginTop: 2 },
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, marginBottom: 8 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cce0e4',
  },
  tabBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  tabTextActive: { color: '#fff' },
  section: { padding: 12, gap: 10 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#d5e8eb' },
  cardHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  avatar: { width: 38, height: 38, borderRadius: 10, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0d3f46' },
  cardMeta: { fontSize: 12, color: '#5f8087', marginTop: 2 },
  roleBadge: { backgroundColor: Colors.primary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  roleBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  superBadge: { backgroundColor: '#fef3c7', borderColor: '#f59e0b', borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 },
  superBadgeText: { color: '#92400e', fontSize: 10, fontWeight: '700' },
  youBadge: { backgroundColor: '#d6ecf4', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  youBadgeText: { color: '#0e3b43', fontSize: 10, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 10 },
  pageChip: { backgroundColor: '#e6f4f5', borderColor: '#c3e1e5', borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  pageChipText: { color: '#154d55', fontSize: 11, fontWeight: '600' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#edf4f5' },
  pwBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fef9e7', borderColor: '#f0d08a', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  pwBtnText: { color: '#8a5a00', fontSize: 12, fontWeight: '700' },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#e6f4f5', borderColor: '#9ccfd5', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  editBtnText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  removeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff5f5', borderColor: '#ffcdd2', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  removeBtnText: { color: '#c62828', fontSize: 12, fontWeight: '700' },
  stepTitle: { fontSize: 15, fontWeight: '800', color: '#0d3f46', marginBottom: 8 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: '#154d55', textTransform: 'uppercase', marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: '#f8fbfb', borderWidth: 1, borderColor: '#c9dfe3', borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9, fontSize: 13.5, color: '#0d3f46', marginBottom: 6 },
  dropBtn: { width: 42, height: 42, borderRadius: 9, backgroundColor: '#eef6f7', borderWidth: 1, borderColor: '#c9dfe3', alignItems: 'center', justifyContent: 'center' },
  comboBox: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#b5dce0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6, marginBottom: 4 },
  comboRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#edf4f5' },
  comboText: { fontSize: 13.5, color: '#0d3f46' },
  comboAddBtn: { paddingVertical: 9, alignItems: 'center', backgroundColor: '#f2fafb', borderRadius: 7, marginVertical: 4 },
  comboAddText: { fontSize: 13, fontWeight: '700', color: Colors.primary },
  permWrap: { backgroundColor: '#f8fbfc', borderWidth: 1, borderColor: '#d5e8eb', borderRadius: 12, padding: 10 },
  permToolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#dcecef' },
  permCount: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  quickBtn: { backgroundColor: '#e6f4f5', borderWidth: 1, borderColor: '#b5dce0', borderRadius: 7, paddingHorizontal: 9, paddingVertical: 4 },
  quickBtnText: { fontSize: 11.5, fontWeight: '700', color: Colors.primary },
  permSectionTitle: { fontSize: 10.5, fontWeight: '800', color: '#5f8087', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 },
  permCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dbecef', borderRadius: 10, padding: 9, marginBottom: 6 },
  permCardActive: { borderColor: Colors.primary, backgroundColor: '#f2fafb' },
  permCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  permParentTouch: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  permLabel: { fontSize: 13, color: '#0d3f46', flexShrink: 1 },
  subToggleBtn: { backgroundColor: '#e6f4f5', borderColor: '#c3e1e5', borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  subToggleText: { fontSize: 11, fontWeight: '700', color: Colors.primary },
  subWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#d5e8eb' },
  subChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d5e8eb', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  subChipActive: { backgroundColor: '#dff1f3', borderColor: Colors.primary },
  subChipText: { fontSize: 11.5, color: '#0d3f46' },
  primaryBtn: { backgroundColor: Colors.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '700' },
  secondaryBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#b9d4d9', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { color: Colors.primary, fontSize: 13.5, fontWeight: '700' },
  emptyBox: { backgroundColor: '#fff', borderRadius: 12, padding: 24, margin: 12, alignItems: 'center', borderWidth: 1, borderColor: '#d5e8eb' },
  emptyText: { fontSize: 13, color: '#5f8087', textAlign: 'center', marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(13,40,44,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, maxHeight: '90%' },
  modalTitle: { fontSize: 16.5, fontWeight: '800', color: '#0d3f46' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
});
