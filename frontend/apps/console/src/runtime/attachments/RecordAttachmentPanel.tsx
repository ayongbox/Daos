import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Modal,
  Space,
  Tag,
  Typography,
  Upload
} from 'antd';
import { DownloadOutlined, EyeOutlined, UploadOutlined } from '@ant-design/icons';
import { ApiError } from '@daos/sdk';
import { EmptyState, ErrorState, ForbiddenState, SkeletonCard, tokens } from '@daos/ui';
import {
  api,
  errorText,
  type RecordAttachment,
  type RecordAttachmentVersion
} from '../../api';

const PREVIEW_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

function normalizeType(value: string | null | undefined): string {
  return (value ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export function canPreviewAttachment(contentType: string): boolean {
  return PREVIEW_TYPES.has(normalizeType(contentType));
}

export function formatAttachmentSize(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '-';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('zh-CN');
}

function RequestFailure({
  cause,
  fallback,
  onRetry
}: {
  cause: unknown;
  fallback: string;
  onRetry: () => void;
}) {
  const description = errorText(cause, fallback) ?? '登录状态已失效';
  if (cause instanceof ApiError && cause.status === 403) {
    return <ForbiddenState compact description={description} />;
  }
  return <ErrorState compact description={description} onRetry={onRetry} />;
}

interface PreviewTarget {
  attachmentId: string;
  version: number;
  fileName: string;
  contentType: string;
}

export function RecordAttachmentPanel({
  appId,
  tableId,
  recordId,
  readOnly = false
}: {
  appId: string;
  tableId: string;
  recordId: string;
  readOnly?: boolean;
}) {
  const { message } = AntApp.useApp();
  const [attachments, setAttachments] = useState<RecordAttachment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [previewRetryKey, setPreviewRetryKey] = useState(0);
  const previewSequence = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    api
      .recordAttachments(appId, tableId, recordId)
      .then((value) => {
        if (!cancelled) setAttachments(value);
      })
      .catch((cause) => {
        if (!cancelled) setLoadError(cause);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, tableId, recordId, retryKey]);

  useEffect(() => {
    if (!previewTarget) return;
    const requestId = ++previewSequence.current;
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewUrl(null);
    setPreviewType(null);
    api
      .recordAttachmentContent(
        appId,
        previewTarget.attachmentId,
        previewTarget.version,
        'preview'
      )
      .then((blob) => {
        if (requestId !== previewSequence.current) return;
        const responseType = normalizeType(blob.type);
        if (!PREVIEW_TYPES.has(responseType)) {
          throw new Error('服务端返回了不允许内嵌预览的内容类型，请改用下载');
        }
        setPreviewType(responseType);
        setPreviewUrl(URL.createObjectURL(blob));
      })
      .catch((cause) => {
        if (requestId === previewSequence.current) setPreviewError(cause);
      })
      .finally(() => {
        if (requestId === previewSequence.current) setPreviewLoading(false);
      });
  }, [appId, previewTarget, previewRetryKey]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(
    () => () => {
      previewSequence.current += 1;
    },
    []
  );

  function refresh() {
    setRetryKey((value) => value + 1);
  }

  async function upload(file: File, attachment?: RecordAttachment) {
    if (readOnly || uploadingKey) return;
    const key = attachment?.id ?? 'new';
    setUploadingKey(key);
    try {
      const next = attachment
        ? await api.addRecordAttachmentVersion(appId, attachment.id, attachment.currentVersion, file)
        : await api.uploadRecordAttachment(appId, tableId, recordId, file);
      setAttachments((current) => {
        const items = current ?? [];
        return attachment
          ? items.map((item) => (item.id === next.id ? next : item))
          : [...items, next];
      });
      message.success(attachment ? `已上传 v${next.currentVersion}` : '附件上传成功');
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        message.warning(errorText(cause, '附件版本已变化，正在刷新') ?? '附件版本已变化，正在刷新');
        refresh();
      } else {
        const text = errorText(cause, '附件上传失败');
        if (text) message.error(text);
      }
    } finally {
      setUploadingKey(null);
    }
  }

  async function download(attachmentId: string, version: RecordAttachmentVersion) {
    const key = `${attachmentId}:${version.version}`;
    if (downloadingKey) return;
    setDownloadingKey(key);
    try {
      const blob = await api.recordAttachmentContent(appId, attachmentId, version.version, 'download');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = version.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) {
      const text = errorText(cause, '附件下载失败');
      if (text) message.error(text);
    } finally {
      setDownloadingKey(null);
    }
  }

  function openPreview(attachmentId: string, version: RecordAttachmentVersion) {
    if (!canPreviewAttachment(version.contentType)) {
      message.info('该文件类型仅支持下载');
      return;
    }
    setPreviewTarget({
      attachmentId,
      version: version.version,
      fileName: version.fileName,
      contentType: version.contentType
    });
  }

  function closePreview() {
    previewSequence.current += 1;
    setPreviewTarget(null);
    setPreviewUrl(null);
    setPreviewType(null);
    setPreviewError(null);
    setPreviewLoading(false);
  }

  function renderVersion(attachment: RecordAttachment, version: RecordAttachmentVersion) {
    const current = version.version === attachment.currentVersion;
    const key = `${attachment.id}:${version.version}`;
    return (
      <div
        key={key}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          padding: '10px 0',
          borderTop: `1px solid ${tokens.colorBorder}`
        }}
      >
        <Tag color={current ? 'blue' : undefined}>{current ? `当前 v${version.version}` : `历史 v${version.version}`}</Tag>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <Typography.Text strong ellipsis style={{ display: 'block' }}>
            {version.fileName}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            {formatAttachmentSize(version.size)} · {version.uploader} · {formatTime(version.createdAt)}
          </Typography.Text>
        </div>
        <Button
          size="small"
          icon={<EyeOutlined />}
          disabled={!canPreviewAttachment(version.contentType)}
          title={canPreviewAttachment(version.contentType) ? '安全预览' : '仅 PDF、PNG、JPEG、WEBP 支持预览'}
          onClick={() => openPreview(attachment.id, version)}
        >
          预览
        </Button>
        <Button
          size="small"
          icon={<DownloadOutlined />}
          loading={downloadingKey === key}
          onClick={() => void download(attachment.id, version)}
        >
          下载
        </Button>
      </div>
    );
  }

  const selectedPreviewVersion = previewTarget
    ? attachments
        ?.find((attachment) => attachment.id === previewTarget.attachmentId)
        ?.versions.find((version) => version.version === previewTarget.version)
    : undefined;

  return (
    <Card
      size="small"
      title="记录附件"
      extra={
        <Space size={8}>
          <Button size="small" onClick={refresh} disabled={loading}>刷新</Button>
          {!readOnly ? (
            <Upload
              showUploadList={false}
              disabled={uploadingKey !== null}
              beforeUpload={(file) => {
                void upload(file);
                return false;
              }}
            >
              <Button size="small" type="primary" icon={<UploadOutlined />} loading={uploadingKey === 'new'}>
                上传附件
              </Button>
            </Upload>
          ) : null}
        </Space>
      }
    >
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        {readOnly ? (
          <Alert type="info" showIcon message="设计预览或归档应用中的附件只读，禁止上传新版本。" />
        ) : null}
        {loading && !attachments ? (
          <SkeletonCard rows={4} />
        ) : loadError ? (
          <RequestFailure cause={loadError} fallback="附件加载失败" onRetry={refresh} />
        ) : !attachments || attachments.length === 0 ? (
          <EmptyState
            compact
            title="暂无附件"
            description={readOnly ? '当前记录没有可查看的附件。' : '上传文件后会生成不可变的 v1 版本。'}
          />
        ) : (
          attachments.map((attachment) => {
            const current = attachment.versions.find(
              (version) => version.version === attachment.currentVersion
            );
            const versions = [...attachment.versions].sort((left, right) => right.version - left.version);
            return (
              <Card
                key={attachment.id}
                size="small"
                type="inner"
                title={current?.fileName ?? `附件 ${attachment.id}`}
                extra={
                  !readOnly ? (
                    <Upload
                      showUploadList={false}
                      disabled={uploadingKey !== null}
                      beforeUpload={(file) => {
                        void upload(file, attachment);
                        return false;
                      }}
                    >
                      <Button size="small" icon={<UploadOutlined />} loading={uploadingKey === attachment.id}>
                        上传新版本
                      </Button>
                    </Upload>
                  ) : null
                }
              >
                {versions.length > 0 ? (
                  versions.map((version) => renderVersion(attachment, version))
                ) : (
                  <EmptyState compact title="附件没有可用版本" />
                )}
              </Card>
            );
          })
        )}
      </Space>

      <Modal
        title={previewTarget ? `${previewTarget.fileName} · v${previewTarget.version}` : '附件预览'}
        open={previewTarget !== null}
        onCancel={closePreview}
        width="min(960px, calc(100vw - 48px))"
        destroyOnHidden
        footer={
          <Space>
            {previewTarget && selectedPreviewVersion ? (
              <Button
                icon={<DownloadOutlined />}
                loading={downloadingKey === `${previewTarget.attachmentId}:${previewTarget.version}`}
                onClick={() => void download(previewTarget.attachmentId, selectedPreviewVersion)}
              >
                下载
              </Button>
            ) : null}
            <Button type="primary" onClick={closePreview}>关闭</Button>
          </Space>
        }
      >
        {previewLoading ? (
          <SkeletonCard rows={6} />
        ) : previewError ? (
          <RequestFailure
            cause={previewError}
            fallback="附件预览失败"
            onRetry={() => setPreviewRetryKey((value) => value + 1)}
          />
        ) : previewUrl && previewType === 'application/pdf' ? (
          <iframe
            title={previewTarget?.fileName ?? 'PDF 预览'}
            src={previewUrl}
            style={{ width: '100%', height: '65vh', border: 0, background: tokens.colorFillTertiary }}
          />
        ) : previewUrl && previewType?.startsWith('image/') ? (
          <div style={{ textAlign: 'center', background: tokens.colorFillTertiary }}>
            <img
              src={previewUrl}
              alt={previewTarget?.fileName ?? '附件预览'}
              style={{ display: 'block', maxWidth: '100%', maxHeight: '65vh', margin: '0 auto', objectFit: 'contain' }}
            />
          </div>
        ) : (
          <EmptyState compact title="暂无可预览内容" />
        )}
      </Modal>
    </Card>
  );
}
