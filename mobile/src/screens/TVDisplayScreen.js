import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Alert,
  Image,
  Animated,
  Easing,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioPlayer } from 'expo-audio';
import API from '../api';
import { Colors } from '../colors';
import { clearSession } from '../session';
import AppIcon from '../components/AppIcon';

const TV_PROMO_VIDEO = require('../../assets/sorgavasal-tv.mp4');
const TV_CHIME_AUDIO = require('../../assets/tv-chime.wav');

const REFRESH_MS = 5000;
const PAGE_SIZE = 8;
const PAGE_ROTATE_MS = 6500;

const NOTE_PALETTES = [
  { bg: '#ffd7c9', fold: '#f5b8a3', pin: '#3b8291', chip: '#ffece5', badge: '#f4c2b0' },
  { bg: '#fff0a8', fold: '#edd777', pin: '#2a7b78', chip: '#fff8d4', badge: '#efe092' },
  { bg: '#c5f2d6', fold: '#9de0b7', pin: '#2a6f7a', chip: '#e3faeb', badge: '#aae4bf' },
  { bg: '#c9eaf6', fold: '#9fd4e8', pin: '#1f6473', chip: '#e6f6fc', badge: '#b1def0' },
  { bg: '#f9d8c4', fold: '#ebbc9f', pin: '#3b7485', chip: '#fcebe1', badge: '#ecc5ad' },
  { bg: '#e3d0f7', fold: '#c9ace8', pin: '#3b5d85', chip: '#f2e9fc', badge: '#d2b7ed' },
  { bg: '#ffe8b6', fold: '#f0ce84', pin: '#2a7a78', chip: '#fff4da', badge: '#f3d99d' },
  { bg: '#e2f4f7', fold: '#bedfe6', pin: '#1b6472', chip: '#f1fafc', badge: '#cae8ee' },
];

const NOTE_TILTS = ['-1.2deg', '0.9deg', '-0.7deg', '1.1deg', '0.8deg', '-1.1deg', '0.6deg', '-0.8deg'];

const MARQUEE_TEXT =
  'Watch your token number on screen for pickup   •   Please keep your QR code ready at the counter   •   Fresh daily meals prepared with care   •   Thank you for dining at Pavin Cafeteria   •   ';

const clockFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const elapsedLabel = (createdAt) => {
  const mins = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return 'now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m`;
};

export default function TVDisplayScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [orders, setOrders] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [connIssue, setConnIssue] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const loadedOnce = useRef(false);
  const knownReadyIds = useRef(new Set());

  const videoPlayer = useVideoPlayer(TV_PROMO_VIDEO, (player) => {
    player.loop = true;
    player.muted = true;
    player.play();
  });
  const chimePlayer = useAudioPlayer(TV_CHIME_AUDIO);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const marqueeX = useRef(new Animated.Value(0)).current;

  const numCols = width >= 960 ? 4 : width >= 540 ? 2 : 1;

  const fetchOrders = useCallback(async () => {
    try {
      const res = await API.get('/tv/orders');
      const nextOrders = Array.isArray(res.data) ? res.data : [];
      const nextReadyIds = new Set(nextOrders.filter((o) => o.status === 'ready').map((o) => o.id));
      let hasNewReady = false;
      if (loadedOnce.current) {
        nextReadyIds.forEach((id) => {
          if (!knownReadyIds.current.has(id)) hasNewReady = true;
        });
      }
      knownReadyIds.current = nextReadyIds;
      setOrders(nextOrders);
      if (hasNewReady && soundEnabled) {
        try {
          chimePlayer.seekTo(0);
          chimePlayer.play();
        } catch {}
      }
      setConnIssue(false);
      loadedOnce.current = true;
    } catch (err) {
      if (err.response?.status === 401) {
        await clearSession();
        navigation.replace('Login');
        return;
      }
      if (err.response?.status === 403) {
        navigation.replace('Menu');
        return;
      }
      setConnIssue(true);
    }
  }, [navigation, soundEnabled, chimePlayer]);

  useEffect(() => {
    fetchOrders();
    const poll = setInterval(fetchOrders, REFRESH_MS);
    return () => clearInterval(poll);
  }, [fetchOrders]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Pulsing live indicator
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.35, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  // Continuous bottom Live Board marquee
  useEffect(() => {
    marqueeX.setValue(0);
    const loop = Animated.loop(
      Animated.timing(marqueeX, {
        toValue: -920,
        duration: 18000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [marqueeX]);

  const readyOrders = orders.filter((o) => o.status === 'ready');
  const totalPages = Math.max(1, Math.ceil(readyOrders.length / PAGE_SIZE));

  useEffect(() => {
    if (pageIdx >= totalPages) setPageIdx(0);
  }, [pageIdx, totalPages]);

  // Auto-paginate when more than 8 orders are ready
  useEffect(() => {
    if (totalPages <= 1) return;
    const timer = setInterval(() => {
      Animated.timing(fadeAnim, { toValue: 0.25, duration: 220, useNativeDriver: true }).start(() => {
        setPageIdx((prev) => (prev + 1) % totalPages);
        Animated.timing(fadeAnim, { toValue: 1, duration: 320, useNativeDriver: true }).start();
      });
    }, PAGE_ROTATE_MS);
    return () => clearInterval(timer);
  }, [totalPages, fadeAnim]);

  const visibleOrders = readyOrders.slice(pageIdx * PAGE_SIZE, (pageIdx + 1) * PAGE_SIZE);

  const clearKOTs = () => {
    Alert.alert('Clear KOTs', 'Clear all pending KOTs? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            await API.post('/orders/clear-kot');
            fetchOrders();
          } catch {
            Alert.alert('Error', 'Could not clear KOTs');
          }
        },
      },
    ]);
  };

  const logout = async () => {
    await clearSession();
    navigation.replace('Login');
  };

  const cardWidthPct = numCols === 4 ? '23.4%' : numCols === 2 ? '48.2%' : '100%';

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor="#072126" />

      {/* ── Top Header ── */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerCard}>
          <View style={styles.brandBlock}>
            <View style={styles.logoBadge}>
              <Image
                source={require('../../assets/sorgavasal-logo.jpg')}
                style={styles.logoImg}
                resizeMode="contain"
              />
            </View>
            <View style={{ flexShrink: 1 }}>
              <View style={styles.liveRow}>
                <Animated.View style={[styles.liveDot, { opacity: pulseAnim }]} />
                <Text style={styles.kicker}>
                  {connIssue ? 'RECONNECTING' : 'LIVE ORDER STATUS'}
                </Text>
              </View>
              <Text style={styles.brand} numberOfLines={1}>PAVIN CAFETERIA</Text>
            </View>
          </View>

          <View style={styles.rightBlock}>
            <View style={styles.readyPill}>
              <Text style={styles.readyCount}>{readyOrders.length}</Text>
              <Text style={styles.readyLabel}>READY</Text>
            </View>

            <View style={styles.clockWrap}>
              <Text style={styles.clock}>{clockFmt.format(now)}</Text>
              <Text style={styles.date}>{dateFmt.format(now)}</Text>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                style={[styles.chimeBtn, !soundEnabled && styles.chimeBtnMuted]}
                onPress={() => setSoundEnabled((v) => !v)}>
                <Text style={styles.actionText}>{soundEnabled ? 'Chime On' : 'Muted'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.clearBtn} onPress={clearKOTs}>
                <Text style={styles.actionText}>Clear</Text>
              </TouchableOpacity>
              {navigation.canGoBack() ? (
                <TouchableOpacity style={styles.navBtn} onPress={() => navigation.goBack()}>
                  <Text style={styles.actionText}>Back</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.navBtn} onPress={logout}>
                  <Text style={styles.actionText}>Logout</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* ── Middle Sticky-Note Grid ── */}
      {readyOrders.length === 0 ? (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyIconCircle}>
            <AppIcon name="utensils" size={38} color="#9ad6de" />
          </View>
          <Text style={styles.emptyTitle}>
            {loadedOnce.current ? 'No orders ready for pickup' : 'Loading live orders…'}
          </Text>
          <Text style={styles.emptySub}>
            Ready token numbers will appear here automatically.
          </Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.gridScroll}
          showsVerticalScrollIndicator={false}>
          <Animated.View style={[styles.grid, { opacity: fadeAnim }]}>
            {visibleOrders.map((o, idx) => {
              const palette = NOTE_PALETTES[(pageIdx * PAGE_SIZE + idx) % NOTE_PALETTES.length];
              const tilt = numCols >= 2 ? NOTE_TILTS[idx % NOTE_TILTS.length] : '0deg';
              const items = Array.isArray(o.items) ? o.items : [];
              return (
                <View
                  key={o.id}
                  style={[
                    styles.noteCard,
                    {
                      width: cardWidthPct,
                      backgroundColor: palette.bg,
                      transform: [{ rotate: tilt }],
                    },
                  ]}>
                  {/* Pushpin */}
                  <View style={[styles.pinDot, { backgroundColor: palette.pin }]} />

                  <View style={styles.noteTop}>
                    <Text style={styles.tokenLabel}>TOKEN / BILL</Text>
                    <View style={[styles.waitBadge, { backgroundColor: palette.badge }]}>
                      <Text style={styles.waitText}>{elapsedLabel(o.created_at)}</Text>
                    </View>
                  </View>

                  <Text style={styles.billNo} numberOfLines={1}>{o.bill_number}</Text>
                  {!!o.customer_name && (
                    <Text style={styles.customerName} numberOfLines={1}>{o.customer_name}</Text>
                  )}

                  {items.length > 0 && (
                    <View style={styles.chipRow}>
                      {items.slice(0, 3).map((it, iIdx) => (
                        <View key={`${o.id}-i-${iIdx}`} style={[styles.itemChip, { backgroundColor: palette.chip }]}>
                          <Text style={styles.itemChipText} numberOfLines={1}>
                            {it.name || it.item_name} ×{it.quantity}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {!!o.slot_name && (
                    <Text style={styles.slotText} numberOfLines={1}>Slot: {o.slot_name}</Text>
                  )}

                  <View style={styles.readyBadge}>
                    <AppIcon name="check-circle" size={13} color="#ffffff" />
                    <Text style={styles.readyBadgeText}>Ready for Pickup</Text>
                  </View>

                  {/* Folded corner */}
                  <View
                    style={[
                      styles.foldCorner,
                      { borderTopColor: palette.fold, borderRightColor: '#072126' },
                    ]}
                  />
                </View>
              );
            })}
          </Animated.View>

          {totalPages > 1 && (
            <View style={styles.pagerRow}>
              {Array.from({ length: totalPages }).map((_, i) => (
                <View key={i} style={[styles.pagerDot, i === pageIdx && styles.pagerDotActive]} />
              ))}
              <Text style={styles.pagerText}>PAGE {pageIdx + 1} / {totalPages}</Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* ── Bottom Promo Video Strip (expands cleanly on idle) ── */}
      <View style={[styles.videoDock, readyOrders.length === 0 && styles.videoDockHero]}>
        <VideoView
          player={videoPlayer}
          style={styles.videoView}
          contentFit="contain"
          nativeControls={false}
          allowsFullscreen={false}
          allowsPictureInPicture={false}
        />
        <View style={styles.videoPill}>
          <View style={styles.videoPillDot} />
          <Text style={styles.videoPillText}>SORGAVASAL · PAVIN CAFETERIA</Text>
        </View>
      </View>

      {/* ── Bottom Live Board Ticker ── */}
      <View style={[styles.tickerBar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
        <View style={styles.tickerBadge}>
          <Text style={styles.tickerBadgeText}>LIVE BOARD</Text>
        </View>
        <View style={styles.tickerTrack}>
          <Animated.Text
            style={[styles.tickerText, { transform: [{ translateX: marqueeX }] }]}
            numberOfLines={1}>
            {MARQUEE_TEXT}{MARQUEE_TEXT}
          </Animated.Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#072126' },
  header: { paddingHorizontal: 12, paddingBottom: 8, backgroundColor: '#072126' },
  headerCard: {
    backgroundColor: '#0d363e',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(195,233,239,0.2)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  brandBlock: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  logoBadge: {
    backgroundColor: Colors.white,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  logoImg: { width: 46, height: 28 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4ade80' },
  kicker: { fontSize: 10, fontWeight: '800', color: '#9bd8e0', letterSpacing: 1 },
  brand: { fontSize: 19, fontWeight: '900', color: Colors.white, letterSpacing: 0.4 },
  rightBlock: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  readyPill: {
    backgroundColor: 'rgba(22, 163, 74, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.5)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: 'center',
  },
  readyCount: { fontSize: 17, fontWeight: '900', color: '#86efac', lineHeight: 20 },
  readyLabel: { fontSize: 9, fontWeight: '800', color: '#d1fae5', letterSpacing: 0.6 },
  clockWrap: { alignItems: 'flex-end' },
  clock: { fontSize: 15, fontWeight: '800', color: Colors.white },
  date: { fontSize: 10.5, color: '#b7dce2' },
  headerActions: { flexDirection: 'row', gap: 6 },
  chimeBtn: {
    backgroundColor: 'rgba(22, 163, 74, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.55)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chimeBtnMuted: {
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
    borderColor: 'rgba(203, 213, 225, 0.35)',
  },
  clearBtn: {
    backgroundColor: 'rgba(229,57,53,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.55)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  navBtn: {
    backgroundColor: 'rgba(214,236,244,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(214,236,244,0.28)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { color: Colors.white, fontSize: 12, fontWeight: '700' },

  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyIconCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: 'rgba(154,214,222,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(154,214,222,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 21, fontWeight: '800', color: Colors.white, textAlign: 'center' },
  emptySub: { fontSize: 13.5, color: '#a8cfd6', textAlign: 'center', marginTop: 6 },

  gridScroll: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'flex-start' },
  noteCard: {
    borderRadius: 8,
    padding: 14,
    paddingTop: 18,
    minHeight: 152,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 6,
    overflow: 'hidden',
  },
  pinDot: {
    position: 'absolute',
    top: 6,
    alignSelf: 'center',
    left: '48%',
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.8)',
  },
  noteTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  tokenLabel: { fontSize: 10, fontWeight: '800', color: '#42585c', letterSpacing: 0.5 },
  waitBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  waitText: { fontSize: 10.5, fontWeight: '800', color: '#1b3a40' },
  billNo: { fontSize: 20, fontWeight: '900', color: '#0c272c', letterSpacing: 0.3 },
  customerName: { fontSize: 13.5, fontWeight: '700', color: '#1d444a', marginTop: 1, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 6 },
  itemChip: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  itemChipText: { fontSize: 11, fontWeight: '700', color: '#1b3f45' },
  slotText: { fontSize: 11, fontWeight: '600', color: '#3b5c62', marginBottom: 8 },
  readyBadge: {
    marginTop: 'auto',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#155e43',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  readyBadgeText: { color: Colors.white, fontSize: 11, fontWeight: '800' },
  foldCorner: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    borderTopWidth: 16,
    borderRightWidth: 16,
    borderStyle: 'solid',
  },

  pagerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, marginTop: 14 },
  pagerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(214,236,244,0.28)' },
  pagerDotActive: { width: 22, backgroundColor: '#5eead4' },
  pagerText: { color: '#b7dce2', fontSize: 11, fontWeight: '800', marginLeft: 4, letterSpacing: 0.8 },

  videoDock: {
    height: 148,
    backgroundColor: '#051a1f',
    borderTopWidth: 1,
    borderTopColor: 'rgba(195,233,239,0.2)',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  videoDockHero: {
    height: 230,
  },
  videoView: {
    width: '100%',
    height: '100%',
  },
  videoPill: {
    position: 'absolute',
    top: 8,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(7,33,38,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(195,233,239,0.28)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  videoPillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#5eead4' },
  videoPillText: { fontSize: 10, fontWeight: '800', color: '#e2f4f7', letterSpacing: 0.6 },

  tickerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0b2d33',
    borderTopWidth: 1,
    borderTopColor: 'rgba(195,233,239,0.22)',
    minHeight: 40,
  },
  tickerBadge: {
    backgroundColor: '#154d55',
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  tickerBadgeText: { color: '#d6ecf4', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  tickerTrack: { flex: 1, overflow: 'hidden', paddingHorizontal: 10 },
  tickerText: { color: Colors.white, fontSize: 13, fontWeight: '600', width: 2000 },
});
