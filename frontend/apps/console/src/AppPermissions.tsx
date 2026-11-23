import { Button, Card, Tabs } from 'antd';
import { EmptyState, PageHeader, SectionHeader } from '@daos/ui';

/**
 * 权限与成员（应用级）：P0 只落地导航与页面骨架，
 * 成员、角色权限、数据范围三段按设计稿分区，真实读写由平台治理批次接入。
 */
export function AppPermissions({ appName }: { appName?: string | null }) {
  const sections = [
    {
      key: 'members',
      label: '成员',
      title: '应用成员',
      empty: '暂无成员',
      hint: '应用创建者默认为所有者，协作者将在此处管理。'
    },
    {
      key: 'roles',
      label: '角色与权限',
      title: '角色与权限',
      empty: '暂无角色',
      hint: '角色用于聚合资源与动作，可绑定到成员或部门。'
    },
    {
      key: 'scopes',
      label: '数据范围',
      title: '数据范围',
      empty: '暂无数据范围',
      hint: '数据范围用于限定成员可见的记录集合。'
    }
  ];

  return (
    <div>
      <PageHeader
        title="权限与成员"
        description={
          appName
            ? `管理「${appName}」的成员、角色与数据范围。`
            : '管理应用的成员、角色与数据范围。'
        }
        extra={
          <Button type="primary" disabled>
            添加成员
          </Button>
        }
      />
      <Tabs
        style={{ marginTop: 16 }}
        items={sections.map((section) => ({
          key: section.key,
          label: section.label,
          children: (
            <Card size="small" styles={{ body: { padding: '8px 20px 20px' } }}>
              <SectionHeader title={section.title} />
              <EmptyState compact title={section.empty} description={section.hint} />
            </Card>
          )
        }))}
      />
    </div>
  );
}
