import { Feather } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { VoiceCallResponse } from '@/types/voice';
import { getVoiceCallStatusLabel } from '../utils/voiceCallPure';

export interface VoiceCallModalProps {
  call: VoiceCallResponse | null;
  isIncoming: boolean;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  counterpartName: string;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
}

export function VoiceCallModal({
  call,
  isIncoming,
  isMuted,
  isSpeakerOn,
  isConnecting,
  isReconnecting,
  elapsedSeconds,
  errorMessage,
  counterpartName,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
  onToggleSpeaker,
}: VoiceCallModalProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();

  if (!call) return null;

  const isRingingIncoming = call.status === 'RINGING' && isIncoming;
  const isActive = call.status === 'ACTIVE';
  const statusLabel = getVoiceCallStatusLabel({
    status: call.status,
    isIncoming,
    isConnecting,
    isReconnecting,
    elapsedSeconds,
  });

  const roleLabel =
    (isIncoming ? call.callerRole : call.calleeRole) === 'PROVIDER'
      ? 'Thợ sửa xe'
      : 'Khách hàng';

  return (
    <Modal
      visible={Boolean(call)}
      animationType="fade"
      transparent={false}
      onRequestClose={() => {
        if (isRingingIncoming) {
          onReject();
        } else {
          onHangup();
        }
      }}
    >
      <View
        testID="voice-call-modal"
        style={[
          styles.container,
          {
            paddingTop: insets.top + 32,
            paddingBottom: insets.bottom + 36,
          },
        ]}
      >
        <View style={styles.badge}>
          <Feather name="phone-call" size={14} color="#FFFFFF" />
          <AppText variant="caption" weight="700" style={styles.badgeText}>
            Cuộc gọi thoại MotoFix
          </AppText>
        </View>

        <View style={styles.centerBlock}>
          <View
            style={[
              styles.avatarCircle,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <Feather name="user" size={44} color="#FFFFFF" />
          </View>

          <AppText variant="h2" align="center" style={styles.name}>
            {counterpartName || 'Đối tác MotoFix'}
          </AppText>
          <AppText variant="caption" align="center" style={styles.roleText}>
            {roleLabel}
          </AppText>

          <AppText
            testID="voice-call-status"
            variant="body"
            weight="600"
            align="center"
            style={[
              styles.statusText,
              isActive && styles.statusTextActive,
            ]}
          >
            {statusLabel}
          </AppText>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Feather name="alert-circle" size={14} color="#FCA5A5" />
              <AppText variant="caption" align="center" style={styles.errorText}>
                {errorMessage}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.controlsArea}>
          {isRingingIncoming ? (
            <View style={styles.actionsRow}>
              <View style={styles.actionItem}>
                <Pressable
                  testID="voice-call-reject-btn"
                  onPress={onReject}
                  accessibilityRole="button"
                  accessibilityLabel="Từ chối cuộc gọi"
                  style={[styles.circleBtn, styles.dangerBtn]}
                >
                  <Feather name="phone-off" size={26} color="#FFFFFF" />
                </Pressable>
                <AppText variant="caption" style={styles.actionLabel}>
                  Từ chối
                </AppText>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  testID="voice-call-accept-btn"
                  onPress={onAccept}
                  accessibilityRole="button"
                  accessibilityLabel="Chấp nhận cuộc gọi"
                  style={[styles.circleBtn, styles.acceptBtn]}
                >
                  <Feather name="phone" size={26} color="#FFFFFF" />
                </Pressable>
                <AppText variant="caption" style={styles.actionLabel}>
                  Trả lời
                </AppText>
              </View>
            </View>
          ) : (
            <View style={styles.actionsRow}>
              <View style={styles.actionItem}>
                <Pressable
                  testID="voice-call-mute-btn"
                  onPress={onToggleMute}
                  accessibilityRole="button"
                  accessibilityLabel={isMuted ? 'Bật micro' : 'Tắt micro'}
                  style={[
                    styles.circleBtn,
                    isMuted ? styles.activeToggleBtn : styles.neutralBtn,
                  ]}
                >
                  <Feather
                    name={isMuted ? 'mic-off' : 'mic'}
                    size={24}
                    color={isMuted ? '#111827' : '#FFFFFF'}
                  />
                </Pressable>
                <AppText variant="caption" style={styles.actionLabel}>
                  {isMuted ? 'Đã tắt mic' : 'Mic'}
                </AppText>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  testID="voice-call-speaker-btn"
                  onPress={onToggleSpeaker}
                  accessibilityRole="button"
                  accessibilityLabel={isSpeakerOn ? 'Tắt loa ngoài' : 'Bật loa ngoài'}
                  style={[
                    styles.circleBtn,
                    isSpeakerOn ? styles.activeToggleBtn : styles.neutralBtn,
                  ]}
                >
                  <Feather
                    name={isSpeakerOn ? 'volume-2' : 'volume-1'}
                    size={24}
                    color={isSpeakerOn ? '#111827' : '#FFFFFF'}
                  />
                </Pressable>
                <AppText variant="caption" style={styles.actionLabel}>
                  {isSpeakerOn ? 'Loa ngoài' : 'Loa'}
                </AppText>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  testID="voice-call-hangup-btn"
                  onPress={onHangup}
                  accessibilityRole="button"
                  accessibilityLabel={isActive ? 'Kết thúc cuộc gọi' : 'Hủy cuộc gọi'}
                  style={[styles.circleBtn, styles.dangerBtn]}
                >
                  <Feather name="phone-off" size={26} color="#FFFFFF" />
                </Pressable>
                <AppText variant="caption" style={styles.actionLabel}>
                  {isActive ? 'Kết thúc' : 'Hủy'}
                </AppText>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  badgeText: {
    color: '#FFFFFF',
  },
  centerBlock: {
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  name: {
    color: '#FFFFFF',
    fontSize: 24,
  },
  roleText: {
    color: '#94A3B8',
    fontSize: 14,
  },
  statusText: {
    color: '#CBD5E1',
    marginTop: 6,
    fontSize: 17,
  },
  statusTextActive: {
    color: '#4ADE80',
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(239,68,68,0.18)',
    maxWidth: 320,
  },
  errorText: {
    color: '#FCA5A5',
    flexShrink: 1,
  },
  controlsArea: {
    width: '100%',
    alignItems: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 32,
  },
  actionItem: {
    alignItems: 'center',
    gap: 8,
    minWidth: 72,
  },
  circleBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  neutralBtn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  activeToggleBtn: {
    backgroundColor: '#FFFFFF',
  },
  acceptBtn: {
    backgroundColor: '#16A34A',
  },
  dangerBtn: {
    backgroundColor: '#DC2626',
  },
  actionLabel: {
    color: '#E2E8F0',
    fontSize: 13,
  },
});
