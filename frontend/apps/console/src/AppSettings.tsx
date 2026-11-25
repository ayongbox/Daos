import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  App as AntApp,
  Button,
  Checkbox,
  Input,
  Modal,
  Popover,
  Select,
  Switch,
  Typography
} from 'antd';
import {
  CheckOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
  UploadOutlined
} from '@ant-design/icons';
import {
  ErrorState,
  ForbiddenState,
  LabeledSelect,
  PageHeader,
  SkeletonCard,
  StatusTag,
  tokens
} from '@daos/ui';
import { ApiError } from '@daos/sdk';
import type { SchemaApp } from '@daos/metadata';
import {
  api,
  errorText,
  type AppSettingsSnapshot,
  type AppSummary,
  type BusinessDomainView,
  type QuotaUsage,
  type StorageModeValue
} from './api';
import { AppIcon, AppIconGrid, appIconLabel } from './appIcons';

/**
 * 应用设置：基本信息 / 存储与共享 / 默认与配额 / 数据与元数据 / 危险区五段。
 * 所有可写字段经 `PUT /api/apps/{appId}/settings` 落库，归档/恢复/删除走独立接口。
 */
export function AppSettings({
  app,
  summary,
  onSaved,
  onDeleted,
  onOpenReleases,
  onImportMetadata
}: {
  app: SchemaApp;
  summary: AppSummary | null;
  onSaved: (next: SchemaApp) => void;
  onDeleted: () => void;
  onOpenReleases: () => void;
  onImportMetadata: () => void;
}) {
  const { message, modal } = AntApp.useApp();
  const [snapshot, setSnapshot] = useState<AppSettingsSnapshot | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [baseline, setBaseline] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportKinds, setExportKinds] = useState<ExportKinds>(DEFAULT_EXPORT_KINDS);
  const [domains, setDomains] = useState<BusinessDomainView[]>([]);

  const applySnapshot = useCallback((next: AppSettingsSnapshot) => {
    setSnapshot(next);
    const state: SettingsForm = {
      displayName: next.displayName,
      description: next.description ?? '',
      icon: next.icon ?? null,
      domain: next.domain ?? '',
      storageMode: next.storageMode,
      shareable: next.shareable,
      defaultRoleCode: next.defaultRoleCode ?? null
    };
    setForm(state);
    setBaseline(serialize(state));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      applySnapshot(await api.appSettings(app.id));
    } catch (cause) {
      setLoadError(cause);
    } finally {
      setLoading(false);
    }
  }, [app.id, applySnapshot]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api
      .listBusinessDomains()
      .then((list) => setDomains(list.filter((item) => !item.deleted)))
      .catch(() => setDomains([]));
  }, []);

  const dirty = Boolean(form && baseline && serialize(form) !== baseline);
  const archived = Boolean(snapshot?.archived);

  const patch = (next: Partial<SettingsForm>) => {
    setForm((current) => (current ? { ...current, ...next } : current));
  };

  const save = async () => {
    if (!form) return;
    const displayName = form.displayName.trim();
    if (!displayName) {
      message.error('应用名称不能为空');
      return;
    }
    setSaving(true);
    try {
      const next = await api.saveAppSettings(app.id, {
        displayName,
        description: form.description,
        icon: form.icon,
        storageMode: form.storageMode,
        shareable: form.shareable,
        defaultRoleCode: form.defaultRoleCode,
        // domain 三态：未变更不传（后端保持原值），清空传 '' 归「未分类」。
        domain: form.domain === (snapshot?.domain ?? '') ? undefined : form.domain
      });
      applySnapshot(await api.appSettings(app.id));
      onSaved(next);
      message.success('设置已保存');
    } catch (cause) {
      const text = errorText(cause, '保存设置失败');
      if (text) message.error(text);
    } finally {
      setSaving(false);
    }
  };

  const confirmArchive = () => {
    modal.confirm({
      title: '归档应用？',
      icon: <ExclamationCircleOutlined style={{ color: tokens.colorWarning }} />,
      content:
        '归档后应用将在应用中心隐藏，运行端转为只读；已有数据与发布快照保留，可随时恢复。',
      okText: '归档',
      cancelText: '取消',
      onOk: async () => {
        setArchiving(true);
        try {
          const next = await api.archiveApp(app.id);
          applySnapshot(await api.appSettings(app.id));
          onSaved(next);
          message.success('应用已归档');
        } catch (cause) {
          const text = errorText(cause, '归档失败');
          if (text) message.error(text);
        } finally {
          setArchiving(false);
        }
      }
    });
  };

  const confirmRestore = () => {
    modal.confirm({
      title: '恢复应用？',
      content: '恢复后应用重新出现在应用中心，运行端恢复可写。',
      okText: '恢复',
      cancelText: '取消',
      onOk: async () => {
        setArchiving(true);
        try {
          const next = await api.restoreApp(app.id);
          applySnapshot(await api.appSettings(app.id));
          onSaved(next);
          message.success('应用已恢复');
        } catch (cause) {
          const text = errorText(cause, '恢复失败');
          if (text) message.error(text);
        } finally {
          setArchiving(false);
        }
      }
    });
  };

  const confirmDelete = async () => {
    if (deleteInput.trim() !== app.displayName) return;
    setDeleting(true);
    try {
      await api.deleteApp(app.id);
      setDeleteOpen(false);
      message.success('应用已删除');
      onDeleted();
    } catch (cause) {
      const text = errorText(cause, '删除应用失败');
      if (text) message.error(text);
    } finally {
      setDeleting(false);
    }
  };

  const exportMetadata = () => {
    const payload = {
      ...app,
      tables: exportKinds.tables ? app.tables : [],
      forms: exportKinds.forms ? app.forms : [],
      views: exportKinds.views ? app.views : [],
      menus: exportKinds.menus ? app.menus : [],
      exportedAt: new Date().toISOString()
    };
    downloadJson(`app-${app.code}-metadata.json`, payload);
    setExportOpen(false);
    message.success('元数据已导出');
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(app.code);
      message.success('应用编码已复制');
    } catch {
      message.error('复制失败，请手动选择编码');
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader title="应用设置" description={`${app.displayName} · ${app.code}`} />
        <SkeletonCard rows={8} style={{ marginTop: 16 }} />
      </div>
    );
  }

  if (loadError) {
    const forbidden = loadError instanceof ApiError && loadError.status === 403;
    return (
      <div>
        <PageHeader title="应用设置" description={`${app.displayName} · ${app.code}`} />
        {forbidden ? (
          <ForbiddenState
            title="无权查看应用设置"
            description="当前账号缺少该应用的管理权限，请联系应用负责人或管理员。"
          />
        ) : (
          <ErrorState
            title="设置加载失败"
            description={errorText(loadError, '请检查网络后重试') ?? undefined}
            onRetry={() => void load()}
          />
        )}
      </div>
    );
  }

  if (!snapshot || !form) return null;

  const quota = snapshot.quota;

  return (
    <div>
      <PageHeader
        title="应用设置"
        description={`${app.displayName} · ${app.code}`}
        extra={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {archived ? (
              <StatusTag tone="warning" dot>
                已归档 · 只读
              </StatusTag>
            ) : dirty ? (
              <StatusTag tone="warning" dot>
                有未保存更改
              </StatusTag>
            ) : (
              <StatusTag tone="success" dot>
                已保存
              </StatusTag>
            )}
            <Button type="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>
              保存设置
            </Button>
          </div>
        }
      />

      {archived ? (
        <div
          style={{
            marginTop: 16,
            padding: '12px 16px',
            borderRadius: tokens.radiusMd,
            border: `1px solid ${tokens.colorWarningBorder}`,
            background: tokens.colorWarningBg,
            color: tokens.colorWarningText,
            fontSize: tokens.fontSizeMd
          }}
        >
          该应用已归档：应用中心默认隐藏，运行端为只读，
          <Button type="link" size="small" loading={archiving} onClick={confirmRestore}>
            立即恢复
          </Button>
        </div>
      ) : null}

      <div
        style={{
          marginTop: 16,
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: tokens.radiusMd,
          overflow: 'hidden'
        }}
      >
        <SettingSection
          title="基本信息"
          description="应用的身份信息。编码发布后不可修改，它决定物理表名前缀。"
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 24px' }}>
            <Field label="应用名称">
              <Input
                value={form.displayName}
                maxLength={40}
                onChange={(event) => patch({ displayName: event.target.value })}
                placeholder="请输入应用名称"
                disabled={archived}
              />
            </Field>
            <Field label="应用编码">
              <Input
                value={app.code}
                readOnly
                prefix={<LockOutlined style={{ color: tokens.colorTextTertiary }} />}
                suffix={
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    aria-label="复制应用编码"
                    onClick={() => void copyCode()}
                  />
                }
                style={{
                  background: tokens.colorFillTertiary,
                  fontFamily: tokens.fontFamilyMono,
                  color: tokens.colorTextPrimary
                }}
              />
              <Hint>发布后不可修改，影响物理表名与元数据引用。</Hint>
            </Field>
            <div>
              <LabeledSelect
                label="业务域"
                value={form.domain}
                width="100%"
                options={[
                  { value: '', label: '未分类' },
                  ...domains.map((item) => ({ value: item.code, label: item.name })),
                  ...(form.domain && !domains.some((item) => item.code === form.domain)
                    ? [{ value: form.domain, label: `${form.domain}（已删除）` }]
                    : [])
                ]}
                onChange={(value) => patch({ domain: String(value) })}
                style={archived ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
              />
              <Hint>用于应用中心分组展示；业务域删除后应用暂列未知分组（以编码标识）殿后展示。</Hint>
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <Field label="应用图标">
              <IconPicker
                value={form.icon ?? undefined}
                disabled={archived}
                onChange={(icon) => patch({ icon })}
              />
            </Field>
          </div>

          <div style={{ marginTop: 18 }}>
            <Field label="应用描述">
              <Input.TextArea
                value={form.description}
                maxLength={200}
                showCount
                autoSize={{ minRows: 3, maxRows: 6 }}
                placeholder="一句话说明这个应用解决什么问题"
                disabled={archived}
                onChange={(event) => patch({ description: event.target.value })}
              />
            </Field>
          </div>
        </SettingSection>

        <SettingSection
          title="存储与共享"
          description="存储方式决定新建表是否生成物理表；共享允许其他应用只读引用本应用的生效快照。"
        >
          <Label>存储方式</Label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
            {STORAGE_MODES.map((mode) => {
              const selected = form.storageMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  disabled={archived}
                  aria-pressed={selected}
                  onClick={() => patch({ storageMode: mode.value })}
                  style={{
                    position: 'relative',
                    textAlign: 'left',
                    padding: 14,
                    borderRadius: tokens.radiusMd,
                    border: `1px solid ${selected ? tokens.colorPrimary : tokens.colorBorder}`,
                    boxShadow: selected ? `0 0 0 1px ${tokens.colorPrimary}` : undefined,
                    background: tokens.colorBgContainer,
                    cursor: archived ? 'not-allowed' : 'pointer',
                    opacity: archived ? 0.6 : 1,
                    transition: 'all 150ms ease-out'
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 12,
                      right: 12,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      border: `1px solid ${selected ? tokens.colorPrimary : tokens.colorBorder}`,
                      background: selected ? tokens.colorPrimary : tokens.colorBgContainer,
                      color: selected ? tokens.colorTextInverse : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10
                    }}
                  >
                    <CheckOutlined />
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 26 }}>
                    <span
                      style={{
                        height: 20,
                        padding: '0 7px',
                        borderRadius: 10,
                        fontFamily: tokens.fontFamilyMono,
                        fontSize: tokens.fontSizeSm,
                        background: selected ? tokens.colorPrimaryBg : tokens.colorFillTertiary,
                        border: `1px solid ${selected ? tokens.colorPrimaryBg : tokens.colorBorder}`,
                        color: selected ? tokens.colorPrimary : tokens.colorTextPrimary,
                        display: 'inline-flex',
                        alignItems: 'center'
                      }}
                    >
                      {mode.value}
                    </span>
                    <span style={{ fontSize: tokens.fontSizeMd, fontWeight: 600 }}>{mode.title}</span>
                    {mode.value === 'PHYSICAL' ? (
                      <span
                        style={{
                          fontSize: tokens.fontSizeSm,
                          color: tokens.colorTextSecondary,
                          border: `1px solid ${tokens.colorBorder}`,
                          borderRadius: 9,
                          padding: '0 6px',
                          background: tokens.colorFillTertiary
                        }}
                      >
                        默认
                      </span>
                    ) : null}
                  </span>
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: tokens.fontSizeSm,
                      color: tokens.colorTextSecondary,
                      lineHeight: 1.6
                    }}
                  >
                    {mode.description}
                  </div>
                </button>
              );
            })}
          </div>
          <Hint>存储方式仅对新建表生效，存量表保持原有物理映射；切换不会迁移已有数据。</Hint>

          <div style={{ marginTop: 18, display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            <Switch
              checked={form.shareable}
              disabled={archived}
              onChange={(checked) => patch({ shareable: checked })}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 500 }}>允许其他应用只读引用</div>
              <Hint>
                {snapshot.shareRef
                  ? `引用锁定生效快照 refSnapshotId = ${snapshot.shareRef.snapshotId}（v${snapshot.shareRef.releaseVersion}）。`
                  : '尚未发布版本，暂无可被引用的快照；发布后可开启共享。'}
              </Hint>
            </div>
          </div>
        </SettingSection>

        <SettingSection
          title="默认与配额"
          description="新成员默认角色与发布校验配额。占用来自当前草稿，超限会阻止发布。"
        >
          <Field label="新成员默认角色">
            <Select
              value={form.defaultRoleCode ?? undefined}
              disabled={archived || snapshot.roles.length === 0}
              placeholder={snapshot.roles.length === 0 ? '暂无可用角色' : '选择默认角色'}
              style={{ width: 280 }}
              allowClear
              options={snapshot.roles.map((role) => ({ value: role.code, label: role.name }))}
              onChange={(value) => patch({ defaultRoleCode: value ?? null })}
            />
            <Hint>
              {snapshot.roles.length === 0
                ? '应用暂无角色，请先在「权限与成员」中创建角色。'
                : '在权限与成员中新增成员时默认授予该角色。'}
            </Hint>
          </Field>

          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <QuotaBar label="字段" usage={quota.fields} limit={quota.fieldsLimit} />
            <QuotaBar label="索引" usage={quota.indexes} limit={quota.indexesLimit} />
            <QuotaBar label="关联" usage={quota.relations} limit={quota.relationsLimit} />
            <QuotaBar label="数据表" usage={quota.tables} limit={quota.tablesLimit} hint="平台默认上限" />
          </div>
          <Hint>字段、索引与关联为发布校验上限；数据表上限为平台默认，超出后需拆分应用。</Hint>
        </SettingSection>

        <SettingSection
          title="数据与元数据"
          description="元数据可导出为 JSON 供备份或跨环境建应用；发布历史记录每次发布的版本快照。"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ActionRow
              title="导出元数据"
              description={`将当前草稿导出为 metadata-schema-v1 JSON，包含 ${app.tables.length} 张表、${app.forms.length} 个表单。`}
              action={
                <Button icon={<DownloadOutlined />} onClick={() => setExportOpen(true)}>
                  导出
                </Button>
              }
            />
            <ActionRow
              title="导入元数据"
              description="从 JSON 创建新应用：进入新建向导第②步，粘贴或上传元数据后校验。"
              action={
                <Button icon={<UploadOutlined />} onClick={onImportMetadata}>
                  去导入
                </Button>
              }
            />
            <ActionRow
              title="发布历史"
              description={
                snapshot.latestRelease
                  ? `最近发布 v${snapshot.latestRelease.releaseVersion} · ${snapshot.latestRelease.createdBy} · ${snapshot.latestRelease.createdAt}；共 ${snapshot.publishCount} 次发布。`
                  : '当前应用还没有发布版本。'
              }
              action={
                <Button type="link" onClick={onOpenReleases}>
                  查看发布历史
                </Button>
              }
            />
          </div>
        </SettingSection>
      </div>

      <div
        style={{
          marginTop: 16,
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorErrorBorder}`,
          borderRadius: tokens.radiusMd,
          overflow: 'hidden'
        }}
      >
        <SettingSection
          title="危险区"
          description="归档与删除会影响应用可用范围，操作前请确认影响。"
          first
          titleColor={tokens.colorErrorText}
        >
          <DangerRow
            title="归档应用"
            description="归档后应用在应用中心隐藏、运行端转为只读；数据与发布快照保留，可恢复。"
            action={
              archived ? (
                <Button loading={archiving} onClick={confirmRestore}>
                  恢复应用
                </Button>
              ) : (
                <Button loading={archiving} onClick={confirmArchive}>
                  归档
                </Button>
              )
            }
          />
          <DangerRow
            title="删除应用"
            description="删除后应用从列表移除且不可恢复；已生成的物理表与发布快照按平台策略保留。"
            action={
              <Button
                danger
                disabled={archived}
                onClick={() => {
                  setDeleteInput('');
                  setDeleteOpen(true);
                }}
              >
                删除应用
              </Button>
            }
          />
        </SettingSection>
      </div>

      <Modal
        title="导出元数据"
        open={exportOpen}
        width={420}
        okText="导出 JSON"
        cancelText="取消"
        onCancel={() => setExportOpen(false)}
        onOk={exportMetadata}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
          选择要导出的元数据类型，导出文件为 metadata-schema-v1 JSON，不含业务数据。
        </Typography.Paragraph>
        <Checkbox.Group
          value={Object.entries(exportKinds)
            .filter(([, checked]) => checked)
            .map(([key]) => key)}
          onChange={(values) =>
            setExportKinds({
              tables: values.includes('tables'),
              forms: values.includes('forms'),
              views: values.includes('views'),
              menus: values.includes('menus')
            })
          }
          options={[
            { label: `表结构（${app.tables.length}）`, value: 'tables' },
            { label: `表单（${app.forms.length}）`, value: 'forms' },
            { label: `视图（${app.views.length}）`, value: 'views' },
            { label: `菜单（${app.menus.length}）`, value: 'menus' }
          ]}
        />
        <div style={{ marginTop: 12, fontFamily: tokens.fontFamilyMono, fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
          app-{app.code}-metadata.json
        </div>
      </Modal>

      <Modal
        title="删除应用"
        open={deleteOpen}
        width={440}
        okText="确认删除"
        cancelText="取消"
        okButtonProps={{ danger: true, disabled: deleteInput.trim() !== app.displayName, loading: deleting }}
        onCancel={() => setDeleteOpen(false)}
        onOk={() => void confirmDelete()}
      >
        <Typography.Paragraph>
          删除后应用从列表移除且不可恢复。请输入应用名称
          <Typography.Text strong style={{ fontFamily: tokens.fontFamilyMono }}>
            {' '}
            {app.displayName}{' '}
          </Typography.Text>
          以确认。
        </Typography.Paragraph>
        <Input
          value={deleteInput}
          placeholder={app.displayName}
          onChange={(event) => setDeleteInput(event.target.value)}
          onPressEnter={() => {
            if (deleteInput.trim() === app.displayName) void confirmDelete();
          }}
        />
      </Modal>
    </div>
  );
}

interface SettingsForm {
  displayName: string;
  description: string;
  icon: string | null;
  domain: string;
  storageMode: StorageModeValue;
  shareable: boolean;
  defaultRoleCode: string | null;
}

interface ExportKinds {
  tables: boolean;
  forms: boolean;
  views: boolean;
  menus: boolean;
}

const DEFAULT_EXPORT_KINDS: ExportKinds = {
  tables: true,
  forms: true,
  views: true,
  menus: true
};

const STORAGE_MODES: Array<{
  value: StorageModeValue;
  title: string;
  description: string;
}> = [
  {
    value: 'PHYSICAL',
    title: '物理表',
    description: '每张表映射真实物理表 app_{应用}_{表}，适合大数据量与直接 SQL 分析。'
  },
  {
    value: 'JSON',
    title: '文档存储',
    description: '元数据与数据以 JSON 保存，不生成物理表，适合轻量试点与快速迭代。'
  },
  {
    value: 'HYBRID',
    title: '混合',
    description: '按表选择物理或 JSON 存储，兼顾分析型大表与轻量试点表。'
  }
];

function serialize(state: SettingsForm): string {
  return JSON.stringify({
    displayName: state.displayName.trim(),
    description: state.description.trim(),
    icon: state.icon,
    domain: state.domain,
    storageMode: state.storageMode,
    shareable: state.shareable,
    defaultRoleCode: state.defaultRoleCode
  });
}

function downloadJson(fileName: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function SettingSection({
  title,
  description,
  children,
  first = false,
  titleColor
}: {
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
  first?: boolean;
  titleColor?: string;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '200px 1fr',
        gap: 32,
        padding: '24px 28px',
        borderTop: first ? 'none' : `1px solid ${tokens.colorBorder}`
      }}
    >
      <div>
        <div style={{ fontSize: tokens.fontSizeLg, fontWeight: 600, color: titleColor }}>
          {title}
        </div>
        <div
          style={{
            marginTop: 6,
            fontSize: 13,
            lineHeight: 1.6,
            color: tokens.colorTextSecondary
          }}
        >
          {description}
        </div>
      </div>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div style={{ marginBottom: 6, fontSize: 13, fontWeight: 500 }}>{label}</div>
      {children}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <div style={{ marginBottom: 6, fontSize: 13, fontWeight: 500 }}>{children}</div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        marginTop: 6,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 4,
        fontSize: tokens.fontSizeSm,
        lineHeight: 1.6,
        color: tokens.colorTextSecondary
      }}
    >
      {children}
    </div>
  );
}

function IconPicker({
  value,
  disabled,
  onChange
}: {
  value?: string;
  disabled?: boolean;
  onChange: (icon: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={setOpen}
      content={
        <div style={{ width: 424 }}>
          <AppIconGrid
            value={value}
            onChange={(key) => {
              onChange(key);
              setOpen(false);
            }}
          />
        </div>
      }
    >
      <button
        type="button"
        disabled={disabled}
        style={{
          height: tokens.controlHeight,
          padding: '0 12px 0 6px',
          borderRadius: tokens.radiusSm,
          border: `1px solid ${tokens.colorBorder}`,
          background: tokens.colorBgContainer,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          fontSize: tokens.fontSizeMd,
          color: tokens.colorTextPrimary,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1
        }}
      >
        <AppIcon icon={value} name="应用" size={26} variant="neutral" />
        {appIconLabel(value)}
        <span style={{ color: tokens.colorTextTertiary, fontSize: 10 }}>▼</span>
      </button>
    </Popover>
  );
}

function QuotaBar({
  label,
  usage,
  limit,
  hint
}: {
  label: string;
  usage: number;
  limit: number;
  hint?: string;
}) {
  const percent = limit > 0 ? Math.min(100, Math.round((usage / limit) * 100)) : 0;
  const over = usage > limit;
  const near = !over && usage / Math.max(limit, 1) >= 0.8;
  const tone = over ? tokens.colorError : near ? tokens.colorWarning : tokens.colorPrimary;
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 8,
          marginBottom: 6,
          fontSize: 13
        }}
      >
        <span style={{ fontWeight: 500 }}>{label}</span>
        <span style={{ fontFamily: tokens.fontFamilyMono, color: tone, fontSize: tokens.fontSizeSm }}>
          {usage} / {limit}
        </span>
        {hint ? (
          <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>{hint}</span>
        ) : null}
        {over ? (
          <span style={{ marginLeft: 'auto', fontSize: tokens.fontSizeSm, color: tokens.colorErrorText }}>
            已超限，发布会失败
          </span>
        ) : near ? (
          <span style={{ marginLeft: 'auto', fontSize: tokens.fontSizeSm, color: tokens.colorWarningText }}>
            接近上限
          </span>
        ) : null}
      </div>
      <div
        role="progressbar"
        aria-valuenow={usage}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-label={`${label}使用量`}
        style={{
          height: 6,
          borderRadius: 3,
          background: tokens.colorFillTertiary,
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            width: `${percent}%`,
            height: '100%',
            background: tone,
            transition: 'width 200ms ease-out'
          }}
        />
      </div>
    </div>
  );
}

function ActionRow({
  title,
  description,
  action
}: {
  title: ReactNode;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        paddingBottom: 16,
        borderBottom: `1px solid ${tokens.colorBorder}`
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 500 }}>{title}</div>
        <div
          style={{
            marginTop: 4,
            fontSize: tokens.fontSizeSm,
            color: tokens.colorTextSecondary,
            lineHeight: 1.6
          }}
        >
          {description}
        </div>
      </div>
      <div style={{ flexShrink: 0 }}>{action}</div>
    </div>
  );
}

function DangerRow({
  title,
  description,
  action
}: {
  title: ReactNode;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 16,
        paddingBottom: 16,
        marginBottom: 16,
        borderBottom: `1px solid ${tokens.colorBorder}`
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 500 }}>{title}</div>
        <div
          style={{
            marginTop: 4,
            fontSize: tokens.fontSizeSm,
            color: tokens.colorTextSecondary,
            lineHeight: 1.6
          }}
        >
          {description}
        </div>
      </div>
      <div style={{ flexShrink: 0 }}>{action}</div>
    </div>
  );
}
