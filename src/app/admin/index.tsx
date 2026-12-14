import { Header, Screen } from '@/components/layout';
import { EmptyState } from '@/components/ui';

export default function AdminWorkspaceFoundationScreen() {
  return (
    <Screen header={<Header showBrand brandTheme="admin" subtitle="QUẢN TRỊ VIÊN" />}>
      <EmptyState
        title="Không gian Quản trị viên"
        description="Các màn hình xét duyệt đối tác Quản trị viên sẽ được triển khai ở Đợt 6."
      />
    </Screen>
  );
}
