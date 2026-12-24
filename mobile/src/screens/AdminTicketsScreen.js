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
  Image,
  KeyboardAvoidingView,
  Platform,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import API from '../api';
import { Colors } from '../colors';
import AdminShell from '../components/AdminShell';

const MAX_IMAGE_DATA_LENGTH = 3 * 1024 * 1024;

async function pickSupportImage() {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission Needed', 'Please allow photo library access to attach a screenshot.');
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.65,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  if (!asset.base64) return null;
  const mime = (asset.mimeType || 'image/jpeg').toLowerCase();
  const safeMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)
    ? mime
    : 'image/jpeg';
  const dataUrl = `data:${safeMime};base64,${asset.base64}`;
  if (dataUrl.length > MAX_IMAGE_DATA_LENGTH) {
    Alert.alert('Image Too Large', 'Please pick a screenshot under 2 MB.');
    return null;
  }
  return dataUrl;
}

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'resolved', label: 'Resolved' },
];

const CATEGORIES = ['all', 'Wallet', 'Meal Plan', 'Payment', 'Order', 'Other'];

const STATUS_META = {
  open: { label: 'Open', bg: '#fee2e2', color: '#b91c1c' },
  in_progress: { label: 'In Progress', bg: '#fef3c7', color: '#b45309' },
  resolved: { label: 'Resolved', bg: '#dcfce7', color: '#15803d' },
};

function fmtDateTime(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export default function AdminTicketsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Selected ticket thread
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);

  const loadTickets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (categoryFilter !== 'all') params.category = categoryFilter;
      if (search.trim()) params.search = search.trim();
      const res = await API.get('/tickets', { params });
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not load support tickets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const openThread = async (ticket) => {
    setSelectedTicket(ticket);
    setMessages([]);
    setReplyText('');
    setReplyImage(null);
    setThreadLoading(true);
    try {
      const res = await API.get(`/tickets/${ticket.id}`);
      setSelectedTicket(res.data?.ticket || ticket);
      setMessages(Array.isArray(res.data?.messages) ? res.data.messages : []);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not load ticket conversation');
    } finally {
      setThreadLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (!selectedTicket || selectedTicket.status === newStatus) return;
    setUpdatingStatus(true);
    try {
      const res = await API.patch(`/tickets/${selectedTicket.id}/status`, { status: newStatus });
      setSelectedTicket((prev) => ({ ...prev, ...(res.data || {}), status: newStatus }));
      loadTickets(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleReply = async () => {
    if (!selectedTicket) return;
    const clean = replyText.trim();
    if (!clean && !replyImage) return;
    setSendingReply(true);
    try {
      const res = await API.post(`/tickets/${selectedTicket.id}/messages`, {
        message: clean || null,
        image_data: replyImage || null,
      });
      setReplyText('');
      setReplyImage(null);
      if (res.data?.ticket) setSelectedTicket((prev) => ({ ...prev, ...res.data.ticket }));
      if (res.data?.message) setMessages((prev) => [...prev, res.data.message]);
      loadTickets(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not send reply');
    } finally {
      setSendingReply(false);
    }
  };

  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;

  return (
    <AdminShell
      navigation={navigation}
      activeRoute="AdminTickets"
      title="Support Tickets"
      subtitle="Customer Help Inbox"
      headerRight={
        <TouchableOpacity style={styles.refreshIconBtn} onPress={() => loadTickets(true)}>
          <Ionicons name="refresh" size={18} color={Colors.white} />
        </TouchableOpacity>
      }>
      <ScrollView
        style={styles.body}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadTickets(true)} tintColor={Colors.primary} />
        }
        showsVerticalScrollIndicator={false}>

        {/* Search */}
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={Colors.subtext} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search ticket no, customer, bill no..."
            placeholderTextColor={Colors.light}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
          {!!search && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.light} />
            </TouchableOpacity>
          )}
        </View>

        {/* KPIs */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: '#b91c1c' }]}>{openCount}</Text>
            <Text style={styles.statLabel}>Open</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: '#b45309' }]}>{inProgCount}</Text>
            <Text style={styles.statLabel}>In Progress</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: '#15803d' }]}>{resolvedCount}</Text>
            <Text style={styles.statLabel}>Resolved</Text>
          </View>
        </View>

        {/* Status Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
          {STATUS_TABS.map((t) => {
            const active = statusFilter === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setStatusFilter(t.id)}>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Category Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
          {CATEGORIES.map((c) => {
            const active = categoryFilter === c;
            return (
              <TouchableOpacity
                key={c}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setCategoryFilter(c)}>
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                  {c === 'all' ? 'All Categories' : c}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 36 }} />
        ) : tickets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="checkmark-circle-outline" size={44} color={Colors.light} />
            <Text style={styles.emptyTitle}>No Tickets Found</Text>
            <Text style={styles.emptySub}>Try clearing filters or pull down to refresh.</Text>
          </View>
        ) : (
          tickets.map((t) => {
            const st = STATUS_META[t.status] || STATUS_META.open;
            return (
              <TouchableOpacity key={t.id} style={styles.ticketCard} onPress={() => openThread(t)}>
                <View style={styles.ticketTop}>
                  <Text style={styles.ticketNo}>{t.ticket_number}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                  </View>
                </View>

                <Text style={styles.ticketSubject} numberOfLines={2}>{t.subject}</Text>
                <Text style={styles.customerLine} numberOfLines={1}>
                  {t.customer_name || 'Customer'}{t.customer_email ? ` · ${t.customer_email}` : ''}
                </Text>

                <View style={styles.metaRow}>
                  <View style={styles.catBadge}>
                    <Text style={styles.catText}>{t.category}</Text>
                  </View>
                  {!!t.reference_id && <Text style={styles.refText}>Ref: {t.reference_id}</Text>}
                </View>

                <View style={styles.ticketFooter}>
                  <Text style={styles.footerText}>
                    {t.message_count || 1} msg{(t.message_count || 1) === 1 ? '' : 's'}
                    {t.last_has_image ? ' · Photo' : ''}
                  </Text>
                  <Text style={styles.footerText}>{fmtDateTime(t.updated_at || t.created_at)}</Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* ── Ticket Thread & Status Modal ── */}
      <Modal
        visible={!!selectedTicket}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (previewImage) setPreviewImage(null);
          else setSelectedTicket(null);
        }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <View style={[styles.threadSheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={styles.modalHandle} />
            {selectedTicket && (
              <>
                <View style={styles.modalHeaderRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.ticketNo}>{selectedTicket.ticket_number} · {selectedTicket.category}</Text>
                    <Text style={styles.threadTitle} numberOfLines={2}>{selectedTicket.subject}</Text>
                    <Text style={styles.customerLine}>
                      {selectedTicket.customer_name}{selectedTicket.customer_phone ? ` · ${selectedTicket.customer_phone}` : ''}
                    </Text>
                    {!!selectedTicket.reference_id && (
                      <Text style={styles.refText}>Reference: {selectedTicket.reference_id}</Text>
                    )}
                  </View>
                  <TouchableOpacity onPress={() => { setPreviewImage(null); setSelectedTicket(null); }}>
                    <Ionicons name="close" size={24} color={Colors.subtext} />
                  </TouchableOpacity>
                </View>

                {/* Status Switcher */}
                <View style={styles.statusSwitchRow}>
                  {(['open', 'in_progress', 'resolved']).map((sKey) => {
                    const meta = STATUS_META[sKey];
                    const active = selectedTicket.status === sKey;
                    return (
                      <TouchableOpacity
                        key={sKey}
                        disabled={updatingStatus}
                        style={[
                          styles.statusSwitchBtn,
                          active && { backgroundColor: meta.bg, borderColor: meta.color },
                        ]}
                        onPress={() => handleStatusChange(sKey)}>
                        <Text style={[styles.statusSwitchText, active && { color: meta.color }]}>
                          {meta.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <ScrollView
                  style={styles.threadScroll}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}>
                  {threadLoading ? (
                    <ActivityIndicator size="large" color={Colors.primary} style={{ marginVertical: 28 }} />
                  ) : messages.length === 0 ? (
                    <Text style={styles.emptySub}>No messages yet.</Text>
                  ) : (
                    messages.map((m) => {
                      const isAdmin = m.sender_role === 'admin';
                      return (
                        <View
                          key={m.id}
                          style={[styles.msgBubble, isAdmin ? styles.msgAdmin : styles.msgCustomer]}>
                          <Text style={[styles.msgSender, isAdmin && { color: Colors.primary }]}>
                            {isAdmin ? 'Admin Support' : (m.sender_name || 'Customer')} · {fmtDateTime(m.created_at)}
                          </Text>
                          {!!m.message && <Text style={styles.msgText}>{m.message}</Text>}
                          {!!m.image_data && (
                            <TouchableOpacity
                              activeOpacity={0.85}
                              onPress={() => setPreviewImage(m.image_data)}
                              style={styles.msgImageWrap}>
                              <Image
                                source={{ uri: m.image_data }}
                                style={styles.msgImage}
                                resizeMode="cover"
                              />
                              <View style={styles.msgImageBadge}>
                                <Ionicons name="expand-outline" size={12} color={Colors.white} />
                                <Text style={styles.msgImageBadgeText}>Tap to view</Text>
                              </View>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {!!replyImage && (
                  <View style={styles.replyImgPreviewRow}>
                    <TouchableOpacity activeOpacity={0.85} onPress={() => setPreviewImage(replyImage)}>
                      <Image source={{ uri: replyImage }} style={styles.replyImgThumb} resizeMode="cover" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setReplyImage(null)} style={styles.replyImgRemove}>
                      <Ionicons name="close-circle" size={20} color="#dc2626" />
                    </TouchableOpacity>
                  </View>
                )}
                <View style={styles.replyBar}>
                  <TouchableOpacity
                    style={styles.attachIconBtn}
                    onPress={async () => {
                      const img = await pickSupportImage();
                      if (img) setReplyImage(img);
                    }}>
                    <Ionicons name="image-outline" size={20} color={Colors.primary} />
                  </TouchableOpacity>
                  <TextInput
                    style={styles.replyInput}
                    placeholder="Reply to customer…"
                    placeholderTextColor={Colors.light}
                    value={replyText}
                    onChangeText={setReplyText}
                    multiline
                  />
                  <TouchableOpacity
                    style={[styles.sendBtn, ((!replyText.trim() && !replyImage) || sendingReply) && { opacity: 0.5 }]}
                    onPress={handleReply}
                    disabled={(!replyText.trim() && !replyImage) || sendingReply}>
                    <Ionicons name="send" size={18} color={Colors.white} />
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>

        {/* Fullscreen Attachment Viewer (inside same Modal so iOS/Android never block it) */}
        {!!previewImage && (
          <View style={styles.imgViewer}>
            <TouchableOpacity
              style={[styles.imgClose, { top: insets.top + 14 }]}
              onPress={() => setPreviewImage(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={28} color={Colors.white} />
            </TouchableOpacity>
            <ScrollView
              style={{ width: winW, height: winH }}
              contentContainerStyle={[
                styles.imgScrollContent,
                { minHeight: winH, paddingTop: insets.top + 56, paddingBottom: Math.max(insets.bottom, 24) + 24 },
              ]}
              maximumZoomScale={3}
              minimumZoomScale={1}
              centerContent>
              <Image
                source={{ uri: previewImage }}
                style={{ width: Math.max(200, winW - 24), height: Math.max(260, winH - insets.top - insets.bottom - 120) }}
                resizeMode="contain"
              />
            </ScrollView>
          </View>
        )}
      </Modal>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  refreshIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 14, color: Colors.text, paddingVertical: 2 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 11, color: Colors.subtext, fontWeight: '700', marginTop: 2 },
  tabScroll: { marginBottom: 10, flexGrow: 0 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  tabPillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  tabTextActive: { color: Colors.white },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#edf6f7',
    marginRight: 8,
  },
  catChipActive: { backgroundColor: Colors.dark },
  catChipText: { fontSize: 11.5, fontWeight: '700', color: Colors.subtext },
  catChipTextActive: { color: Colors.white },
  emptyCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 36,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: Colors.text, marginTop: 10 },
  emptySub: { fontSize: 13, color: Colors.subtext, textAlign: 'center', marginTop: 6 },
  ticketCard: {
    backgroundColor: Colors.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  ticketNo: { fontSize: 12, fontWeight: '800', color: Colors.primary, letterSpacing: 0.4 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: '700' },
  ticketSubject: { fontSize: 14.5, fontWeight: '700', color: Colors.text, marginBottom: 3 },
  customerLine: { fontSize: 12, color: Colors.subtext, marginBottom: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 },
  catBadge: { backgroundColor: '#edf6f7', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  catText: { fontSize: 11.5, fontWeight: '700', color: Colors.primary },
  refText: { fontSize: 12, color: Colors.subtext, fontWeight: '600' },
  ticketFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#edf4f5',
    paddingTop: 8,
  },
  footerText: { fontSize: 11.5, color: Colors.subtext },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' },
  threadSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    height: '88%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  threadTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.text, marginTop: 2 },
  statusSwitchRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statusSwitchBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.2,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
  },
  statusSwitchText: { fontSize: 12, fontWeight: '700', color: Colors.subtext },
  threadScroll: { flex: 1, marginBottom: 10 },
  msgBubble: { borderRadius: 14, padding: 12, marginBottom: 10, maxWidth: '88%' },
  msgAdmin: { alignSelf: 'flex-end', backgroundColor: '#e6f3f5', borderWidth: 1, borderColor: '#c5e2e7' },
  msgCustomer: { alignSelf: 'flex-start', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  msgSender: { fontSize: 11, fontWeight: '700', color: Colors.subtext, marginBottom: 4 },
  msgText: { fontSize: 13.5, color: Colors.text, lineHeight: 19 },
  msgImageWrap: { position: 'relative', marginTop: 8, borderRadius: 10, overflow: 'hidden' },
  msgImage: { width: 210, height: 150, borderRadius: 10, backgroundColor: '#e2ecef' },
  msgImageBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11,45,51,0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  msgImageBadgeText: { color: Colors.white, fontSize: 10.5, fontWeight: '700' },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 10,
  },
  replyInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    maxHeight: 90,
    fontSize: 14,
    color: Colors.text,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachIconBtn: {
    width: 40,
    height: 42,
    borderRadius: 11,
    backgroundColor: '#e6f3f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyImgPreviewRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 6 },
  replyImgThumb: { width: 54, height: 54, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  replyImgRemove: { padding: 2 },
  imgViewer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    elevation: 999,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imgScrollContent: {
    flexGrow: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  imgClose: {
    position: 'absolute',
    right: 16,
    zIndex: 1000,
    elevation: 1000,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imgFull: { width: '96%', height: '82%' },
});
