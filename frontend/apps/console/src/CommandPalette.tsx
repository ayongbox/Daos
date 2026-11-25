import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Input, Modal } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { EmptyState, tokens } from '@daos/ui';
import type { AppSummary } from './api';

const KBD_STYLE = {
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: 4,
  padding: '0 4px',
  fontSize: 11,
  lineHeight: '16px',
  color: tokens.colorTextTertiary,
  background: tokens.colorBgContainer
} as const;

interface CommandItem {
  key: string;
  group: '操作' | '页面' | '应用';
  label: string;
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
  disabledHint?: string;
  run: () => void;
}

const NAV_COMMANDS: Array<{ key: string; label: string; requiresApp?: boolean }> = [
  { key: 'apps', label: '应用列表' },
  { key: 'home', label: '工作台', requiresApp: true },
  { key: 'model', label: '数据建模', requiresApp: true },
  { key: 'form', label: '表单设计', requiresApp: true },
  { key: 'view', label: '视图与报表', requiresApp: true },
  { key: 'page', label: '页面', requiresApp: true },
  { key: 'runtime', label: '预览与运行', requiresApp: true },
  { key: 'release', label: '版本与发布', requiresApp: true },
  { key: 'app-perm', label: '权限与成员', requiresApp: true },
  { key: 'app-setting', label: '应用设置', requiresApp: true },
  { key: 'components', label: '组件预览' },
  { key: 'admin-members', label: '用户管理' },
  { key: 'admin-departments', label: '组织管理' },
  { key: 'admin-business-domains', label: '业务域管理' },
  { key: 'admin-dictionaries', label: '字典管理' }
];

const GROUP_ORDER: CommandItem['group'][] = ['操作', '页面', '应用'];

/**
 * 全局命令面板（⌘K）：切应用、跳页面、新建应用、搜索应用。
 * 键盘路径：↑/↓ 选择，Enter 执行，Esc 关闭。
 */
export function CommandPalette({
  open,
  apps,
  currentAppId,
  onClose,
  onNavigate,
  onSelectApp,
  onCreateApp,
  onSearchApps
}: {
  open: boolean;
  apps: AppSummary[];
  currentAppId: string | null;
  onClose: () => void;
  onNavigate: (key: string) => void;
  onSelectApp: (appId: string) => void;
  onCreateApp: () => void;
  onSearchApps: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        key: 'action:create',
        group: '操作',
        label: '新建应用',
        hint: '打开创建向导',
        run: onCreateApp
      },
      {
        key: 'action:search',
        group: '操作',
        label: '搜索应用',
        hint: '进入应用中心并聚焦搜索框',
        run: onSearchApps
      }
    ];

    const pages: CommandItem[] = NAV_COMMANDS.map((command) => ({
      key: `page:${command.key}`,
      group: '页面',
      label: command.label,
      disabled: Boolean(command.requiresApp) && !currentAppId,
      disabledHint: command.requiresApp ? '需先选择应用' : undefined,
      run: () => onNavigate(command.key)
    }));

    const appItems: CommandItem[] = apps.map((app) => ({
      key: `app:${app.id}`,
      group: '应用',
      label: app.displayName,
      hint: app.code,
      disabled: app.id === currentAppId,
      disabledHint: app.id === currentAppId ? '当前应用' : undefined,
      run: () => onSelectApp(app.id)
    }));

    return [...actions, ...pages, ...appItems];
  }, [apps, currentAppId, onCreateApp, onNavigate, onSearchApps, onSelectApp]);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(text) ||
        (item.hint ?? '').toLowerCase().includes(text) ||
        item.group.includes(text)
    );
  }, [items, query]);

  const enabled = filtered.filter((item) => !item.disabled);
  const activeKey = enabled[Math.min(activeIndex, enabled.length - 1)]?.key ?? null;

  function move(step: number) {
    if (enabled.length === 0) return;
    setActiveIndex((previous) => (previous + step + enabled.length) % enabled.length);
  }

  function execute(item: CommandItem | undefined) {
    if (!item || item.disabled) return;
    item.run();
    onClose();
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      closable={false}
      width={560}
      destroyOnHidden
      styles={{ body: { padding: 0 } }}
    >
      <Input
        autoFocus
        variant="borderless"
        size="large"
        prefix={<SearchOutlined style={{ color: tokens.colorTextTertiary }} />}
        placeholder="搜索应用、跳转页面或执行命令"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            move(1);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            move(-1);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            execute(filtered.find((item) => item.key === activeKey));
          } else if (event.key === 'Escape') {
            onClose();
          }
        }}
        style={{
          height: 52,
          padding: '0 16px',
          borderBottom: `1px solid ${tokens.colorBorder}`,
          fontSize: tokens.fontSizeLg
        }}
      />

      <div style={{ maxHeight: 360, overflow: 'auto', padding: 8 }}>
        {filtered.length === 0 ? (
          <EmptyState compact title="没有匹配的命令" description="换一个关键词试试。" />
        ) : (
          GROUP_ORDER.map((group) => {
            const groupItems = filtered.filter((item) => item.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group}>
                <div
                  style={{
                    padding: '8px 12px 4px',
                    fontSize: tokens.fontSizeSm,
                    color: tokens.colorTextTertiary
                  }}
                >
                  {group}
                </div>
                {groupItems.map((item) => {
                  const active = item.key === activeKey;
                  return (
                    <div
                      key={item.key}
                      onMouseEnter={() => {
                        const index = enabled.findIndex((entry) => entry.key === item.key);
                        if (index >= 0) setActiveIndex(index);
                      }}
                      onClick={() => execute(item)}
                      style={{
                        height: 40,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '0 12px',
                        borderRadius: tokens.radiusSm,
                        cursor: item.disabled ? 'not-allowed' : 'pointer',
                        background: active ? tokens.colorPrimaryBg : 'transparent',
                        color: item.disabled ? tokens.colorTextDisabled : tokens.colorTextPrimary,
                        fontSize: tokens.fontSizeMd
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.label}
                      </span>
                      {item.disabledHint ? (
                        <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
                          {item.disabledHint}
                        </span>
                      ) : item.hint ? (
                        <span
                          style={{
                            fontFamily: tokens.fontFamilyMono,
                            fontSize: tokens.fontSizeSm,
                            color: tokens.colorTextTertiary
                          }}
                        >
                          {item.hint}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          height: 36,
          padding: '0 16px',
          borderTop: `1px solid ${tokens.colorBorder}`,
          background: tokens.colorFillTertiary,
          fontSize: tokens.fontSizeSm,
          color: tokens.colorTextSecondary
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={KBD_STYLE}>↑</span>
          <span style={KBD_STYLE}>↓</span>
          选择
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={KBD_STYLE}>↵</span>
          执行
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={KBD_STYLE}>esc</span>
          关闭
        </span>
      </div>
    </Modal>
  );
}
