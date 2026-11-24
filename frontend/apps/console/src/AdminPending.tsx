import { Card } from 'antd';
import { EmptyState, PageHeader } from '@daos/ui';

/** 尚未接入的治理屏占位：只说明批次，不渲染任何示例数据。 */
export function AdminPending({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Card size="small" style={{ marginTop: 16 }}>
        <EmptyState
          compact
          title="尚未接入"
          description="该屏将在后续批次接入，当前不展示示例数据。"
        />
      </Card>
    </div>
  );
}
