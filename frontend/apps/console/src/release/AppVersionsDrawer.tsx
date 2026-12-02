import { useEffect, useState } from 'react';
import { App as AntApp, Drawer, Modal, Spin } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { tokens } from '@daos/ui';
import {
  api,
  errorText,
  type ReleasePreflightReport,
  type ReleaseView,
  type RollbackPreview
} from '../api';

const MONO = tokens.fontFamilyMono;

/**
 * 版本记录抽屉（设计稿 daos-app-workbench.html #versions）：发布历史 + 迁移记录 DDL
 * + 回滚到上一版本（二次确认后切换 currentRelease，不回退已执行 DDL）。
 */
export function AppVersionsDrawer({
  appId,
  open,
  onClose,
  onRefresh,
  onGoRelease
}: {
  appId: string;
  open: boolean;
  onClose: () => void;
  onRefresh?: () => void;
  onGoRelease?: () => void;
}) {
  const { message } = AntApp.useApp();
  const [releases, setReleases] = useState<ReleaseView[]>([]);
  const [preflight, setPreflight] = useState<ReleasePreflightReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [rollbackTarget, setRollbackTarget] = useState<ReleaseView | null>(null);
  const [rollbackPreview, setRollbackPreview] = useState<RollbackPreview | null>(null);
  const [rollbackBusy, setRollbackBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.releases(appId).catch(() => [] as ReleaseView[]),
      api.releasePreflight(appId).catch(() => null)
    ])
      .then(([list, report]) => {
        if (cancelled) return;
        setReleases(list);
        setPreflight(report);
      })
      .catch((cause) => message.error(errorText(cause, '版本记录加载失败')))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, open]);

  const sorted = [...releases].sort((left, right) => right.releaseVersion - left.releaseVersion);
  const activeRelease = sorted.find((release) => release.active) ?? null;
  const rollbackTargetByDefault =
    activeRelease === null
      ? null
      : (sorted.find((release) => release.releaseVersion < activeRelease.releaseVersion) ?? null);
  const pendingSteps = preflight?.plan?.steps ?? [];
  const pendingCount = preflight?.hasChanges ? pendingSteps.length : 0;

  /** 打开回滚确认：先取 rollbackPreview（currentRelease 切换信息 + 数据丢失警告）。 */
  async function openRollbackConfirm(target: ReleaseView) {
    setRollbackTarget(target);
    setRollbackPreview(null);
    try {
      setRollbackPreview(await api.rollbackPreview(appId, target.releaseVersion));
    } catch (cause) {
      message.error(errorText(cause, '回滚预览加载失败'));
      setRollbackTarget(null);
    }
  }

  async function confirmRollback() {
    const target = rollbackTarget;
    const expectedActiveSnapshotId = rollbackPreview?.activeSnapshotId ?? preflight?.activeSnapshotId;
    if (target === null || !expectedActiveSnapshotId) {
      message.error('缺少当前生效快照，无法回滚');
      return;
    }
    setRollbackBusy(true);
    try {
      await api.rollbackToVersion(appId, target.releaseVersion, expectedActiveSnapshotId);
      message.success(`已回滚到 v${target.releaseVersion}`);
      setRollbackTarget(null);
      const [list, report] = await Promise.all([
        api.releases(appId).catch(() => [] as ReleaseView[]),
        api.releasePreflight(appId).catch(() => null)
      ]);
      setReleases(list);
      setPreflight(report);
      onRefresh?.();
    } catch (cause) {
      message.error(errorText(cause, '回滚失败'));
    } finally {
      setRollbackBusy(false);
    }
  }

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        width={480}
        closable={false}
        styles={{
          mask: { background: 'rgba(17,24,39,0.45)' },
          content: { boxShadow: '-8px 0 32px rgba(31,35,41,0.12)' },
          body: { padding: 0, display: 'flex', flexDirection: 'column' },
          header: { display: 'none' }
        }}
      >
        <div
          style={{
            flex: 'none',
            height: 56,
            display: 'flex',
            alignItems: 'center',
            padding: '0 20px',
            borderBottom: `1px solid ${tokens.colorBorder}`
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 600 }}>版本记录</div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            style={{
              marginLeft: 'auto',
              width: 28,
              height: 28,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'none',
              border: 'none',
              color: tokens.colorTextSecondary,
              cursor: 'pointer',
              fontFamily: 'inherit'
            }}
          >
            ×
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 16 }}>
          {loading ? (
            <div style={{ padding: '48px 0', textAlign: 'center' }}>
              <Spin />
            </div>
          ) : (
            <>
              <div style={secStyle}>
                <span style={secTitleStyle}>发布历史</span>
                <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
              </div>
              {sorted.length === 0 ? (
                <div style={{ fontSize: 13, color: tokens.colorTextSecondary, padding: '4px 0 12px' }}>
                  还没有发布过版本
                </div>
              ) : null}
              {sorted.map((release) => (
                <div
                  key={release.releaseVersion}
                  style={{
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: release.active
                      ? `1px solid ${tokens.colorSuccessBorder}`
                      : '1px solid transparent',
                    background: release.active ? tokens.colorSuccessBg : 'transparent'
                  }}
                >
                  <span style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600, width: 38, flex: 'none' }}>
                    v{release.releaseVersion}
                  </span>
                  {release.active ? (
                    <span
                      style={{
                        height: 22,
                        padding: '0 8px',
                        borderRadius: 11,
                        fontSize: 12,
                        fontWeight: 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        background: tokens.colorSuccessBg,
                        border: `1px solid ${tokens.colorSuccessBorder}`,
                        color: tokens.colorSuccessText,
                        flex: 'none'
                      }}
                    >
                      当前生效
                    </span>
                  ) : null}
                  <span style={{ flex: 1 }} />
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: 12,
                      color: tokens.colorTextSecondary,
                      flex: 'none'
                    }}
                  >
                    hash {release.contentHash.slice(0, 8)}
                  </span>
                  <span style={{ fontSize: 13, color: tokens.colorTextSecondary, flex: 'none' }}>
                    {dayjs(release.createdAt).format('YYYY-MM-DD HH:mm')} 由 {release.createdBy} 发布
                  </span>
                </div>
              ))}

              <div style={{ ...secStyle, marginTop: 16 }}>
                <span style={secTitleStyle}>迁移记录</span>
                <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
                <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>
                  草稿 v{preflight?.targetVersion ?? '—'} 待执行 {pendingCount} 条
                </span>
              </div>
              {pendingCount > 0 ? (
                <pre
                  style={{
                    margin: 0,
                    fontFamily: MONO,
                    fontSize: 14,
                    lineHeight: 1.7,
                    color: tokens.colorTextPrimary,
                    background: tokens.colorFillTertiary,
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: 6,
                    padding: 12,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word'
                  }}
                >
                  {pendingSteps.map((step) => step.forwardSql).join('\n')}
                </pre>
              ) : (
                <div style={{ fontSize: 13, color: tokens.colorTextSecondary, padding: '4px 0' }}>
                  暂无待执行迁移
                </div>
              )}
              <div style={{ fontSize: 12, color: tokens.colorTextSecondary, lineHeight: 1.7, marginTop: 8 }}>
                <div>· 删除字段的物理列保留 _deprecated 后缀，不随发布删除；</div>
                <div>· 执行失败可回滚（rollback: safe）。</div>
              </div>

              {rollbackTargetByDefault ? (
                <div style={{ ...secStyle, marginTop: 16 }}>
                  <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
                  <button
                    type="button"
                    onClick={() => openRollbackConfirm(rollbackTargetByDefault)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '6px 0',
                      fontFamily: 'inherit',
                      fontSize: 14,
                      color: tokens.colorErrorText,
                      cursor: 'pointer'
                    }}
                  >
                    回滚到 v{rollbackTargetByDefault.releaseVersion}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </Drawer>
      <Modal
        open={rollbackTarget !== null}
        width={480}
        closable={false}
        onCancel={() => setRollbackTarget(null)}
        onOk={confirmRollback}
        okText="确认回滚"
        cancelText="取消"
        okButtonProps={{
          danger: true,
          loading: rollbackBusy,
          style: {
            background: 'transparent',
            borderColor: tokens.colorErrorBorder,
            color: tokens.colorErrorText,
            boxShadow: 'none'
          }
        }}
        cancelButtonProps={{ style: { boxShadow: 'none' } }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0 12px' }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              flex: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: tokens.colorWarningBg,
              border: `1px solid ${tokens.colorWarningBorder}`,
              color: tokens.colorWarningText
            }}
          >
            <WarningOutlined style={{ fontSize: 16 }} />
          </span>
          <div style={{ fontSize: 18, fontWeight: 600 }}>
            回滚到 v{rollbackTarget?.releaseVersion}？
          </div>
        </div>
        <div style={{ fontSize: 14, color: tokens.colorTextSecondary, lineHeight: 1.7 }}>
          currentRelease 指针切换，不回退已执行 DDL，被删除物理列保留{' '}
          <code style={chipStyle}>_deprecated</code>。运行端立即切换到 v{rollbackTarget?.releaseVersion}（
          <code style={chipStyle}>
            {rollbackPreview?.targetContentHash?.slice(0, 8) ??
              rollbackTarget?.contentHash.slice(0, 8) ??
              '—'}
          </code>
          ）。
          {rollbackPreview?.dataLossWarning ? (
            <div style={{ color: tokens.colorErrorText, marginTop: 8 }}>{rollbackPreview.dataLossWarning}</div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => {
            setRollbackTarget(null);
            onClose();
            onGoRelease?.();
          }}
          style={{
            marginTop: 12,
            background: 'none',
            border: 'none',
            padding: 0,
            fontFamily: 'inherit',
            fontSize: 13,
            color: tokens.colorPrimary,
            cursor: 'pointer'
          }}
        >
          在发布中心查看版本时间线
        </button>
      </Modal>
    </>
  );
}

const secStyle = {
  height: 34,
  display: 'flex',
  alignItems: 'center',
  gap: 8
} as const;

const secTitleStyle = {
  fontSize: 14,
  fontWeight: 600
} as const;

const chipStyle = {
  fontFamily: MONO,
  fontSize: 12,
  color: tokens.colorTextPrimary,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: 4,
  padding: '1px 6px'
} as const;
