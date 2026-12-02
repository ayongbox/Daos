import { Button, Card, Space, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { ErrorState, SkeletonCard, tokens } from '@daos/ui';
import { api, errorText, type AppHealthReport, type HealthIssue } from '../../api';

export type HealthGroupKey =
  | 'unboundPages'
  | 'invalidFieldRefs'
  | 'incompleteForms'
  | 'permissionIssues'
  | 'unpublishedChanges';

export const GROUPS: Array<{ key: HealthGroupKey; label: string; hint: string }> = [
  { key: 'unboundPages', label: '未绑定数据源的页面', hint: '页面指向的视图/表单缺失或已删除' },
  { key: 'invalidFieldRefs', label: '无效字段引用', hint: '字段、视图、公式等引用了已删除的字段' },
  { key: 'incompleteForms', label: '未完成表单', hint: '表单缺少字段或未绑定数据表' },
  { key: 'permissionIssues', label: '权限问题', hint: '权限规则引用了不存在的角色或资源' },
  { key: 'unpublishedChanges', label: '未发布修改', hint: '搭建改动尚未发布到运行端' }
];

/** 应用健康检查：五类问题分组呈现，可展开查看具体条目并直达修复位置。 */
export function AppHealthPanel({
  appId,
  onRepair
}: {
  appId: string;
  onRepair?: (group: HealthGroupKey, issue: HealthIssue) => void;
}) {
  const [report, setReport] = useState<AppHealthReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState<HealthGroupKey | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setLoading(true);
    api
      .appHealth(appId)
      .then((value) => {
        if (!cancelled) setReport(value);
      })
      .catch((cause) => {
        const text = errorText(cause, '健康检查加载失败');
        if (!cancelled && text) setLoadError(text);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, reloadKey]);

  const total = report
    ? GROUPS.reduce((sum, group) => sum + (report[group.key]?.length ?? 0), 0)
    : 0;

  return (
    <Card
      size="small"
      title={
        <Space size={8}>
          <span>健康检查</span>
          {report ? (
            total === 0 ? (
              <Tag color="green">全部正常</Tag>
            ) : (
              <Tag color="orange">{total} 个问题</Tag>
            )
          ) : null}
        </Space>
      }
      extra={
        <Button
          size="small"
          onClick={() => setReloadKey((value) => value + 1)}
          loading={loading}
        >
          刷新
        </Button>
      }
      styles={{ body: { padding: 16 } }}
    >
      {loading ? (
        <SkeletonCard rows={3} />
      ) : loadError ? (
        <ErrorState
          compact
          description={loadError}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : report ? (
        <Space direction="vertical" size={0} style={{ width: '100%' }}>
          {GROUPS.map((group) => {
            const issues: HealthIssue[] = report[group.key] ?? [];
            const hasIssue = issues.length > 0;
            const open = expanded === group.key;
            return (
              <div
                key={group.key}
                style={{ borderBottom: `1px solid ${tokens.colorBorder}` }}
              >
                <div
                  onClick={() => setExpanded(open ? null : group.key)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 4px',
                    cursor: 'pointer'
                  }}
                >
                  <Typography.Text strong>{group.label}</Typography.Text>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 12, flex: 1, minWidth: 0 }}
                    ellipsis
                  >
                    {group.hint}
                  </Typography.Text>
                  {hasIssue ? (
                    <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                      {issues.length} 个问题
                    </Tag>
                  ) : (
                    <Tag color="green" style={{ marginInlineEnd: 0 }}>
                      正常
                    </Tag>
                  )}
                </div>
                {open ? (
                  <div style={{ padding: '0 4px 10px' }}>
                    {hasIssue ? (
                      <Space
                        direction="vertical"
                        size={4}
                        style={{ width: '100%', paddingLeft: 8 }}
                      >
                        {issues.map((issue, index) => (
                          <div
                            key={`${issue.targetId}-${index}`}
                            onClick={() => onRepair?.(group.key, issue)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '6px 8px',
                              background: tokens.colorFillTertiary,
                              borderRadius: 6,
                              cursor: onRepair ? 'pointer' : 'default'
                            }}
                          >
                            <Typography.Text style={{ fontSize: 12, flex: 1, minWidth: 0 }}>
                              {issue.targetName ? `${issue.targetName}：` : ''}
                              {issue.message}
                            </Typography.Text>
                            {onRepair ? (
                              <Typography.Text
                                type="secondary"
                                style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                              >
                                去处理 →
                              </Typography.Text>
                            ) : null}
                          </div>
                        ))}
                      </Space>
                    ) : (
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: 12, paddingLeft: 8 }}
                      >
                        未发现问题。
                      </Typography.Text>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, paddingTop: 8 }}
          >
            检查时间：{report.checkedAt}
          </Typography.Text>
        </Space>
      ) : null}
    </Card>
  );
}
