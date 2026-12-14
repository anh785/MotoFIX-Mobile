import { Header, Screen } from '@/components/layout';
import { EmptyState } from '@/components/ui';

export default function CustomerWorkspaceFoundationScreen() {
  return (
    <Screen header={<Header showBrand brandTheme="customer" subtitle="KHÁCH HÀNG" />}>
      <EmptyState
        title="Không gian Khách hàng"
        description="Các màn hình nghiệp vụ Khách hàng sẽ được triển khai từ Đợt 2–Đợt 5."
      />
    </Screen>
  );
}
