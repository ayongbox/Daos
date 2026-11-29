import { type ReactNode } from 'react';
import { Avatar, Dropdown } from 'antd';
import { BranchesOutlined, LogoutOutlined, SearchOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';
import { AppVersionsDrawer } from './AppVersionsDrawer';

const MONO = tokens.fontFamilyMono;

/**
 * 应用编辑独立壳：应用内全部搭建页面共用，没有左侧菜单，只有一条 56px 顶栏。
 * 顶栏 = 品牌 Daos + 竖线 + 面包屑「应用中心 / 应用名（/ 能力名）」+ 搜索(⌘K) + 版本记录 + 头像 + 行内动作。
 * actions 为草稿动作插槽（预览迁移/迁移历史/保存草稿/发布），落在顶栏最右（设计稿「发布」位置）；
 * toolbar/status 为可选槽：工作台首页不留 toolbar（操作都在页面里），状态条由工作台自带。
 */
export function AppEditShell({
  appId,
  appName,
  capabilityLabel,
  onBackToApps,
  onBackToHome,
  onOpenSearch,
  onGoRelease,
  hideSearch,
  displayName,
  onLogout,
  onRefresh,
  versionsOpen,
  onVersionsOpenChange,
  fill,
  actions,
  toolbar,
  status,
  children
}: {
  appId: string;
  appName: string;
  capabilityLabel?: string;
  onBackToApps: () => void;
  onBackToHome: () => void;
  onOpenSearch: () => void;
  onGoRelease: () => void;
  /** 表单设计页不留顶栏搜索入口（⌘K 快捷键仍可用）。 */
  hideSearch?: boolean;
  displayName?: string;
  onLogout: () => void;
  onRefresh: () => void;
  versionsOpen: boolean;
  onVersionsOpenChange: (open: boolean) => void;
  /** 子内容自带滚动与底栏（工作台首页）时置 true：主区不留内边距、不滚动。 */
  fill?: boolean;
  /** 顶栏右侧行内动作（预览迁移/迁移历史/保存草稿/发布）：设计稿把发布放在顶栏最右。 */
  actions?: ReactNode;
  toolbar?: ReactNode;
  status?: ReactNode;
  children: ReactNode;
}) {
  const userLabel = displayName?.trim() || '未登录';
  return (
    <div
      style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: tokens.colorBgLayout
      }}
    >
      <header
        style={{
          flex: 'none',
          height: 56,
          background: tokens.colorBgContainer,
          borderBottom: `1px solid ${tokens.colorBorder}`,
          display: 'flex',
          alignItems: 'center',
          padding: '0 16px',
          gap: 12
        }}
      >
        <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '.2px', flex: 'none' }}>
          D<span style={{ color: tokens.colorPrimary }}>a</span>os
        </div>
        <div style={{ width: 1, height: 24, background: tokens.colorBorder, flex: 'none' }} />
        <nav style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, minWidth: 0 }}>
          <CrumbLink label="应用中心" onClick={onBackToApps} />
          <span style={{ color: tokens.colorTextDisabled }}>/</span>
          {capabilityLabel ? (
            <>
              <CrumbLink label={appName} onClick={onBackToHome} />
              <span style={{ color: tokens.colorTextDisabled }}>/</span>
              <span style={{ color: tokens.colorTextPrimary, fontWeight: 500 }}>{capabilityLabel}</span>
            </>
          ) : (
            <span style={{ color: tokens.colorTextPrimary, fontWeight: 500 }}>{appName}</span>
          )}
        </nav>
        <div style={{ flex: 1 }} />
        {hideSearch ? null : (
        <button
          type="button"
          onClick={onOpenSearch}
          style={{
            width: 140,
            height: 32,
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0 8px 0 10px',
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: 6,
            background: tokens.colorBgContainer,
            color: tokens.colorTextSecondary,
            fontSize: 13,
            cursor: 'pointer',
            fontFamily: 'inherit'
          }}
        >
          <SearchOutlined style={{ fontSize: 14 }} />
          <span>搜索</span>
          <span style={{ flex: 1 }} />
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </button>
        )}
        <button
          type="button"
          onClick={() => onVersionsOpenChange(true)}
          style={{
            height: 36,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 16px',
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: 6,
            background: tokens.colorBgContainer,
            color: tokens.colorTextPrimary,
            fontSize: 14,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: 'inherit'
          }}
        >
          <BranchesOutlined />
          版本记录
        </button>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'user', label: userLabel, disabled: true },
              { type: 'divider' },
              { key: 'logout', label: '退出登录', icon: <LogoutOutlined />, danger: true }
            ],
            onClick: ({ key }) => {
              if (key === 'logout') onLogout();
            }
          }}
        >
          <Avatar
            size={28}
            style={{
              background: tokens.colorPrimaryBg,
              color: tokens.colorPrimary,
              fontSize: 13,
              cursor: 'pointer',
              flex: 'none'
            }}
          >
            {userLabel.slice(0, 1)}
          </Avatar>
        </Dropdown>
        {actions}
      </header>
      {toolbar ? (
        <div
          style={{
            flex: 'none',
            height: 48,
            background: tokens.colorBgContainer,
            borderBottom: `1px solid ${tokens.colorBorder}`,
            display: 'flex',
            alignItems: 'center',
            padding: '0 24px',
            gap: 12
          }}
        >
          {toolbar}
        </div>
      ) : null}
      <main
        style={
          fill
            ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }
            : { flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 24px 24px' }
        }
      >
        {children}
      </main>
      {status ? (
        <div
          style={{
            flex: 'none',
            height: 32,
            background: tokens.colorBgContainer,
            borderTop: `1px solid ${tokens.colorBorder}`,
            display: 'flex',
            alignItems: 'center',
            padding: '0 16px',
            gap: 12,
            fontSize: 12,
            color: tokens.colorTextSecondary
          }}
        >
          {status}
        </div>
      ) : null}
      <AppVersionsDrawer
        appId={appId}
        open={versionsOpen}
        onClose={() => onVersionsOpenChange(false)}
        onRefresh={onRefresh}
        onGoRelease={onGoRelease}
      />
    </div>
  );
}

function CrumbLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        color: tokens.colorTextSecondary,
        background: 'none',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        fontSize: 14,
        fontFamily: 'inherit',
        transition: `color 0.15s`
      }}
      onMouseEnter={(event) => {
        event.currentTarget.style.color = tokens.colorPrimary;
      }}
      onMouseLeave={(event) => {
        event.currentTarget.style.color = tokens.colorTextSecondary;
      }}
    >
      {label}
    </button>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        width: 20,
        height: 20,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: 4,
        fontSize: 12,
        color: tokens.colorTextSecondaryStrong,
        background: tokens.colorBgContainer,
        fontFamily: MONO,
        flexShrink: 0
      }}
    >
      {children}
    </span>
  );
}
