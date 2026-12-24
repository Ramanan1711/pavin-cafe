import React from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../colors';
import AppIcon from './AppIcon';

/**
 * Reusable three-dot trigger button matching web Admin kebab menus.
 */
export function KebabButton({ onPress, accessibilityLabel = 'More actions' }) {
  return (
    <TouchableOpacity
      style={styles.kebabBtn}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}>
      <AppIcon name="kebab" size={18} color={Colors.primary} />
    </TouchableOpacity>
  );
}

/**
 * Clean Sorgavasal bottom-sheet action menu showing item context and actions.
 */
export default function ActionMenuModal({ visible, title, subtitle, meta, actions = [], onClose }) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.title} numberOfLines={2}>{title}</Text>
              {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
              {!!meta && <Text style={styles.meta}>{meta}</Text>}
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <AppIcon name="close" size={16} color={Colors.subtext} />
            </TouchableOpacity>
          </View>

          <View style={styles.actionList}>
            {actions.filter(Boolean).map((action, idx) => {
              const isDanger = action.tone === 'danger';
              const isSuccess = action.tone === 'success';
              const tint = isDanger ? '#dc2626' : isSuccess ? '#15803d' : Colors.primary;
              return (
                <TouchableOpacity
                  key={`${action.label}-${idx}`}
                  style={[styles.actionRow, isDanger && styles.actionRowDanger]}
                  onPress={() => {
                    onClose();
                    action.onPress?.();
                  }}>
                  <View
                    style={[
                      styles.iconWrap,
                      isDanger && { backgroundColor: '#fee2e2' },
                      isSuccess && { backgroundColor: '#dcfce7' },
                    ]}>
                    <AppIcon name={action.icon || 'check-circle'} size={17} color={tint} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.actionLabel, isDanger && { color: '#b91c1c' }]}>
                      {action.label}
                    </Text>
                    {!!action.description && (
                      <Text style={styles.actionDesc}>{action.description}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  kebabBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cfe4e8',
    backgroundColor: '#f4fafb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(7,30,34,0.52)' },
  backdrop: { flex: 1 },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: '#e6f2f4',
    paddingBottom: 12,
    marginBottom: 10,
  },
  title: { fontSize: 16.5, fontWeight: '800', color: Colors.text },
  subtitle: { fontSize: 13, fontWeight: '600', color: Colors.primary, marginTop: 2 },
  meta: { fontSize: 12, color: Colors.subtext, marginTop: 2, lineHeight: 17 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f2f8f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionList: { gap: 8 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 13,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: '#e4f0f2',
  },
  actionRowDanger: { backgroundColor: '#fff5f5', borderColor: '#fecaca' },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#e6f3f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 14.5, fontWeight: '700', color: Colors.text },
  actionDesc: { fontSize: 11.5, color: Colors.subtext, marginTop: 1 },
});
