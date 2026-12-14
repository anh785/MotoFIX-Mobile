import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Header, Screen } from '@/components/layout';
import { AppText, Card, Divider, EmptyState, useToast } from '@/components/ui';
import { OFFICIAL_CONTACT, SUPPORT_EMAIL_HREF, SUPPORT_PHONE_HREF } from '@/config/contact';
import { getSiteInfoTitle, INFO_CONTENT, isSiteInfoTopic } from '@/constants/siteInfo';
import { useAppTheme } from '@/theme';

/**
 * Surfaces Web SiteInfoPage & Footer business info topics natively without a Footer.
 */
export function SiteInfoScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const { topic } = useLocalSearchParams<{ topic?: string }>();

  const validTopic = isSiteInfoTopic(topic) ? topic : null;
  const pageTitle = validTopic ? getSiteInfoTitle(validTopic) : 'Thông tin hỗ trợ';

  const openExternal = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        showToast('Thiết bị không hỗ trợ mở liên kết này.', 'warning');
      }
    } catch {
      showToast('Không thể mở liên kết lúc này.', 'error');
    }
  };

  return (
    <Screen header={<Header title={pageTitle} subtitle="Thông tin MotoFix" showBack />}>
      {!validTopic ? (
        <Card padding="lg">
          <EmptyState
            title="Không tìm thấy nội dung"
            description="Mục thông tin bạn yêu cầu không tồn tại."
          />
        </Card>
      ) : validTopic === 'contact' ? (
        <Card padding="lg" style={styles.card}>
          <AppText variant="h2">Liên hệ hỗ trợ MotoFix</AppText>
          <AppText variant="body" tone="subtext">
            Đội ngũ hỗ trợ MotoFix sẵn sàng giải đáp thắc mắc về tài khoản, cứu hộ và đối tác thợ.
          </AppText>
          <Divider />

          <Pressable
            onPress={() => {
              void openExternal(SUPPORT_PHONE_HREF);
            }}
            style={styles.contactRow}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.colors.primaryLight, borderRadius: theme.radii.default },
              ]}
            >
              <Feather name="phone" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.contactMeta}>
              <AppText variant="caption" tone="subtext">
                Hotline hỗ trợ 24/7
              </AppText>
              <AppText variant="bodyMedium" weight={theme.fontWeights.bold} tone="primary">
                {OFFICIAL_CONTACT.hotline}
              </AppText>
            </View>
          </Pressable>

          <Divider />

          <Pressable
            onPress={() => {
              void openExternal(SUPPORT_EMAIL_HREF);
            }}
            style={styles.contactRow}
          >
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.colors.primaryLight, borderRadius: theme.radii.default },
              ]}
            >
              <Feather name="mail" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.contactMeta}>
              <AppText variant="caption" tone="subtext">
                Email hỗ trợ (phản hồi trong 24 giờ)
              </AppText>
              <AppText variant="bodyMedium" weight={theme.fontWeights.bold} tone="primary">
                {OFFICIAL_CONTACT.email}
              </AppText>
            </View>
          </Pressable>

          <Divider />

          <View style={styles.contactRow}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: theme.colors.primaryLight, borderRadius: theme.radii.default },
              ]}
            >
              <Feather name="map-pin" size={18} color={theme.colors.primary} />
            </View>
            <View style={styles.contactMeta}>
              <AppText variant="caption" tone="subtext">
                Khu vực hoạt động
              </AppText>
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                {OFFICIAL_CONTACT.address}
              </AppText>
            </View>
          </View>
        </Card>
      ) : (
        <Card padding="lg" style={styles.card}>
          <AppText variant="h2">{INFO_CONTENT[validTopic].title}</AppText>
          <Divider />
          {INFO_CONTENT[validTopic].sections.map((section, idx) => (
            <View key={section.heading} style={styles.section}>
              {idx > 0 ? <Divider spacing={4} /> : null}
              <AppText variant="h3">{section.heading}</AppText>
              <AppText variant="body" tone="subtext">
                {section.body}
              </AppText>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
  },
  section: {
    gap: 6,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  iconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactMeta: {
    flex: 1,
    gap: 2,
  },
});
