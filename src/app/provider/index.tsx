import { Header, Screen } from '@/components/layout';
import { EmptyState } from '@/components/ui';

export default function ProviderWorkspaceFoundationScreen() {
  return (
    <Screen header={<Header showBrand brandTheme="provider" subtitle="ĐỐI TÁC THỢ" />}>
      <EmptyState
        title="Không gian Đối tác thợ"
        description="Các màn hình nghiệp vụ Đối tác thợ sẽ được triển khai từ Đợt 2–Đợt 5."
      />
    </Screen>
  );
}
