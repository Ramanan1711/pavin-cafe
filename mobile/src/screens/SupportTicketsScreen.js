import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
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
  if (!asset.base64) {
    Alert.alert('Error', 'Could not read image data. Please try another photo.');
    return null;
  }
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

const CATEGORIES = ['Wallet', 'Meal Plan', 'Payment', 'Order', 'Other'];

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

export default function SupportTicketsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // New ticket modal
  const [createOpen, setCreateOpen] = useState(false);
  const [category, setCategory] = useState('Order');
  const [subject, setSubject] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [message, setMessage] = useState('');
  const [createImage, setCreateImage] = useState(null);
  const [creating, setCreating] = useState(false);

  // Detail / thread modal
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);

  const loadTickets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await API.get('/tickets/my');
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not load your support tickets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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

  const handleCreate = async () => {
    const cleanSubject = subject.trim();
    const cleanMsg = message.trim();
    if (cleanSubject.length < 3) {
      return Alert.alert('Required', 'Please enter a short subject (at least 3 characters).');
    }
    if (!cleanMsg && !createImage) {
      return Alert.alert('Required', 'Please describe your issue or attach a screenshot.');
    }
    setCreating(true);
    try {
      const res = await API.post('/tickets', {
        category,
        subject: cleanSubject,
        reference_id: referenceId.trim() || null,
        message: cleanMsg || null,
        image_data: createImage || null,
      });
      setCreateOpen(false);
      setCategory('Order');
      setSubject('');
      setReferenceId('');
      setMessage('');
      setCreateImage(null);
      await loadTickets();
      if (res.data?.ticket) {
        setSelectedTicket(res.data.ticket);
        setMessages(res.data.messages || []);
      }
      Alert.alert('Ticket Submitted', `Created ${res.data?.ticket?.ticket_number || 'your ticket'}. Our team will respond shortly.`);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create support ticket');
    } finally {
      setCreating(false);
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
      if (res.data?.ticket) setSelectedTicket(res.data.ticket);
      if (res.data?.message) setMessages((prev) => [...prev, res.data.message]);
      loadTickets(true);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not send message');
    } finally {
      setSendingReply(false);
    }
  };

  const openCount = tickets.filter((t) => t.status === 'open').length;
  const inProgCount = tickets.filter((t) => t.status === 'in_progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.hero} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={20} color={Colors.white} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Help &amp; Support</Text>
          <Text style={styles.headerSub}>Raise &amp; track support tickets</Text>
        </View>
        <TouchableOpacity style={styles.newBtn} onPress={() => setCreateOpen(true)}>
          <Ionicons name="add" size={18} color={Colors.white} />
          <Text style={styles.newBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadTickets(true)} tintColor={Colors.primary} />
        }
        showsVerticalScrollIndicator={false}>

        {/* Summary Strip */}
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

        <TouchableOpacity style={styles.raiseBanner} onPress={() => setCreateOpen(true)}>
          <View style={styles.raiseIconWrap}>
            <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.raiseTitle}>Need help with an order or wallet?</Text>
            <Text style={styles.raiseSub}>Tap to raise a ticket with the cafeteria team</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
        </TouchableOpacity>

        {loading ? (
          <ActivityIndicator size="large" color={Colors.primary} style={{ marginTop: 40 }} />
        ) : tickets.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="ticket-outline" size={44} color={Colors.light} />
            <Text style={styles.emptyTitle}>No Support Tickets Yet</Text>
            <Text style={styles.emptySub}>
              If you ever face a payment, order, wallet, or meal plan issue, raise a ticket here.
            </Text>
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

                <View style={styles.metaRow}>
                  <View style={styles.catBadge}>
                    <Text style={styles.catText}>{t.category}</Text>
                  </View>
                  {!!t.reference_id && (
                    <Text style={styles.refText}>Ref: {t.reference_id}</Text>
                  )}
                </View>

                {!!(t.last_message || t.last_has_image) && (
                  <Text style={styles.previewText} numberOfLines={2}>
                    {t.last_sender_role === 'admin' ? 'Support: ' : 'You: '}
                    {t.last_message || 'Photo attachment'}
                  </Text>
                )}

                <View style={styles.ticketFooter}>
                  <Text style={styles.footerText}>
                    {t.message_count || 1} message{(t.message_count || 1) === 1 ? '' : 's'}
                  </Text>
                  <Text style={styles.footerText}>{fmtDateTime(t.updated_at || t.created_at)}</Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* ── Create Ticket Modal ── */}
      <Modal
        visible={createOpen}
        animationType="slide"
        transparent
        onRequestClose={() => !creating && setCreateOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Raise Support Ticket</Text>
              <TouchableOpacity onPress={() => !creating && setCreateOpen(false)}>
                <Ionicons name="close" size={22} color={Colors.subtext} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Category *</Text>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => setCategory(cat)}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Subject *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Payment deducted but order not visible"
                placeholderTextColor={Colors.light}
                maxLength={160}
                value={subject}
                onChangeText={setSubject}
              />

              <Text style={styles.label}>Bill No / Reference ID (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. SG2026-14666 or pay_..."
                placeholderTextColor={Colors.light}
                maxLength={80}
                value={referenceId}
                onChangeText={setReferenceId}
              />

              <Text style={styles.label}>Description *</Text>
              <TextInput
                style={[styles.input, styles.textarea]}
                multiline
                maxLength={2000}
                placeholder="Describe what happened so our team can resolve it quickly..."
                placeholderTextColor={Colors.light}
                value={message}
                onChangeText={setMessage}
              />

              <Text style={styles.label}>Attach Screenshot (Optional)</Text>
              {createImage ? (
                <View style={styles.attachPreviewWrap}>
                  <Image source={{ uri: createImage }} style={styles.attachPreview} resizeMode="cover" />
                  <TouchableOpacity style={styles.attachRemoveBtn} onPress={() => setCreateImage(null)}>
                    <Ionicons name="close" size={16} color={Colors.white} />
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.attachBtn}
                  onPress={async () => {
                    const img = await pickSupportImage();
                    if (img) setCreateImage(img);
                  }}>
                  <Ionicons name="image-outline" size={18} color={Colors.primary} />
                  <Text style={styles.attachBtnText}>Choose Screenshot from Gallery</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, creating && { opacity: 0.6 }]}
                onPress={handleCreate}
                disabled={creating}>
                <Text style={styles.primaryBtnText}>
                  {creating ? 'Submitting…' : 'Submit Ticket'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Conversation Thread Modal ── */}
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
            {selectedTicket && (() => {
              const st = STATUS_META[selectedTicket.status] || STATUS_META.open;
              return (
                <>
                  <View style={styles.modalHeaderRow}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <Text style={styles.ticketNo}>{selectedTicket.ticket_number}</Text>
                        <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                          <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                        </View>
                      </View>
                      <Text style={styles.threadTitle} numberOfLines={2}>{selectedTicket.subject}</Text>
                    </View>
                    <TouchableOpacity onPress={() => { setPreviewImage(null); setSelectedTicket(null); }}>
                      <Ionicons name="close" size={24} color={Colors.subtext} />
                    </TouchableOpacity>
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
                              {isAdmin ? 'Cafeteria Support' : 'You'} · {fmtDateTime(m.created_at)}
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
                      placeholder={selectedTicket.status === 'resolved' ? 'Reply to reopen ticket…' : 'Write a reply…'}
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
              );
            })()}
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    backgroundColor: Colors.hero,
    paddingHorizontal: 14,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(214, 236, 244, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: Colors.white },
  headerSub: { fontSize: 12, color: Colors.pale, marginTop: 1 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newBtnText: { color: Colors.white, fontWeight: '700', fontSize: 13 },
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: { fontSize: 22, fontWeight: '800' },
  statLabel: { fontSize: 11.5, color: Colors.subtext, fontWeight: '700', marginTop: 2 },
  raiseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#e6f3f5',
    borderWidth: 1,
    borderColor: '#c3dfe4',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  raiseIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  raiseTitle: { fontSize: 14, fontWeight: '800', color: Colors.text },
  raiseSub: { fontSize: 12, color: Colors.subtext, marginTop: 1 },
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
  emptySub: { fontSize: 13, color: Colors.subtext, textAlign: 'center', marginTop: 6, lineHeight: 19 },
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
  ticketSubject: { fontSize: 15, fontWeight: '700', color: Colors.text, marginBottom: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 },
  catBadge: { backgroundColor: '#edf6f7', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  catText: { fontSize: 11.5, fontWeight: '700', color: Colors.primary },
  refText: { fontSize: 12, color: Colors.subtext, fontWeight: '600' },
  previewText: { fontSize: 12.5, color: Colors.subtext, marginBottom: 8, lineHeight: 18 },
  ticketFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#edf4f5',
    paddingTop: 8,
  },
  footerText: { fontSize: 11.5, color: Colors.subtext },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(11,45,51,0.55)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '90%',
  },
  threadSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    height: '86%',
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
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.text },
  threadTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.text },
  label: { fontSize: 12, fontWeight: '700', color: Colors.primary, marginTop: 10, marginBottom: 6, textTransform: 'uppercase' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12.5, fontWeight: '700', color: Colors.primary },
  chipTextActive: { color: Colors.white },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1.2,
    borderColor: Colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: Colors.text,
  },
  textarea: { minHeight: 100, textAlignVertical: 'top' },
  noteBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#eef6f7',
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
    alignItems: 'flex-start',
  },
  noteText: { flex: 1, fontSize: 12, color: Colors.subtext, lineHeight: 17 },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  primaryBtnText: { color: Colors.white, fontSize: 15, fontWeight: '800' },
  threadScroll: { flex: 1, marginBottom: 10 },
  msgBubble: { borderRadius: 14, padding: 12, marginBottom: 10, maxWidth: '88%' },
  msgCustomer: { alignSelf: 'flex-end', backgroundColor: '#e6f3f5', borderWidth: 1, borderColor: '#c5e2e7' },
  msgAdmin: { alignSelf: 'flex-start', backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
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
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: Colors.medium,
    backgroundColor: '#f2f9fa',
  },
  attachBtnText: { fontSize: 13.5, fontWeight: '700', color: Colors.primary },
  attachPreviewWrap: { position: 'relative', alignSelf: 'flex-start', marginTop: 4 },
  attachPreview: { width: 120, height: 120, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  attachRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#dc2626',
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
