import { useEffect, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Divider,
  Form,
  Input,
  Space,
  Switch,
  Tag,
  Typography
} from 'antd';
import { LockOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { ErrorState, PageHeader, SkeletonCard, tokens } from '@daos/ui';
import { api, errorText, type AuthSettingsView } from '../api';

interface OidcFormValues {
  providerName: string;
  issuerUrl: string;
  clientId: string;
  clientSecret?: string;
}

const ROW_ICON_STYLE = {
  width: 32,
  height: 32,
  borderRadius: tokens.radiusMd,
  background: tokens.colorFillTertiary,
  color: tokens.colorTextSecondary,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: '0 0 32px'
} as const;

/** 认证设置：本地账密固定启用，OIDC 配置真实读写并支持连通性测试。 */
export function AdminAuth() {
  const { message } = AntApp.useApp();
  const [settings, setSettings] = useState<AuthSettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  const [rotateRequested, setRotateRequested] = useState(false);
  const [form] = Form.useForm<OidcFormValues>();

  function load() {
    setLoading(true);
    setError(null);
    api
      .authSettings()
      .then((value) => {
        setSettings(value);
        setOidcEnabled(value.oidcEnabled);
        setRotateRequested(false);
        form.setFieldsValue({
          providerName: value.providerName,
          issuerUrl: value.issuerUrl,
          clientId: value.clientId,
          clientSecret: ''
        });
      })
      .catch((cause) => setError(errorText(cause) || '认证设置加载失败'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // 平台级设置，只在进入页面时加载一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(values: OidcFormValues) {
    setSaving(true);
    try {
      const updated = await api.saveAuthSettings({
        oidcEnabled: true,
        providerName: values.providerName.trim(),
        issuerUrl: values.issuerUrl.trim(),
        clientId: values.clientId.trim(),
        clientSecret: values.clientSecret?.trim() || undefined
      });
      setSettings(updated);
      setOidcEnabled(updated.oidcEnabled);
      setRotateRequested(false);
      form.setFieldValue('clientSecret', '');
      message.success('认证配置已保存，OIDC 已启用');
    } catch (cause) {
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setSaving(false);
    }
  }

  /** 关闭 OIDC 立即落库，避免收起配置卡后无法保存。 */
  async function toggleOidc(next: boolean) {
    if (next) {
      setOidcEnabled(true);
      return;
    }
    if (!settings) return;
    setOidcEnabled(false);
    if (!settings.oidcEnabled) return;
    setSaving(true);
    try {
      const updated = await api.saveAuthSettings({
        oidcEnabled: false,
        providerName: settings.providerName,
        issuerUrl: settings.issuerUrl,
        clientId: settings.clientId
      });
      setSettings(updated);
      message.success('OIDC 已关闭，登录仅走本地账密');
    } catch (cause) {
      setOidcEnabled(true);
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    const issuerUrl = (form.getFieldValue('issuerUrl') ?? '').trim();
    if (!issuerUrl) {
      message.warning('请先填写 Issuer URL');
      return;
    }
    setTesting(true);
    try {
      const result = await api.testOidcConnection(issuerUrl);
      const text = `${result.message}（${result.latencyMs} ms）`;
      if (result.ok) message.success(text);
      else message.error(text);
    } catch (cause) {
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setTesting(false);
    }
  }

  async function copyCallback() {
    if (!settings) return;
    try {
      await navigator.clipboard.writeText(settings.callbackUrl);
      message.success('回调 URL 已复制');
    } catch {
      message.error('复制失败，请手动选择');
    }
  }

  const secretRequired = !settings?.hasClientSecret || rotateRequested;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader title="认证设置" description="登录方式与单点登录" />

      {loading && !settings ? (
        <Card size="small">
          <SkeletonCard rows={4} />
        </Card>
      ) : error && !settings ? (
        <Card size="small">
          <ErrorState title="认证设置加载失败" description={error} onRetry={load} />
        </Card>
      ) : settings ? (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          onFinish={save}
          disabled={saving}
        >
          <Card size="small">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={ROW_ICON_STYLE}>
                <LockOutlined />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Space size={8}>
                  <Typography.Text strong>本地账密</Typography.Text>
                  <Tag>社区版默认</Tag>
                </Space>
                <div>
                  <Typography.Text type="secondary">
                    内置账号密码登录，社区版默认开启且不可关闭
                  </Typography.Text>
                </div>
              </div>
              <Switch checked disabled />
              <Typography.Text style={{ width: 40, textAlign: 'right' }}>
                启用
              </Typography.Text>
            </div>

            <Divider style={{ margin: '12px 0' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={ROW_ICON_STYLE}>
                <SafetyCertificateOutlined />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Typography.Text strong>OIDC 单点登录</Typography.Text>
                <div>
                  <Typography.Text type="secondary">
                    对接企业身份提供商，开启后展开配置
                  </Typography.Text>
                </div>
              </div>
              <Switch checked={oidcEnabled} onChange={toggleOidc} />
              <Typography.Text
                type={oidcEnabled ? undefined : 'secondary'}
                style={{ width: 40, textAlign: 'right' }}
              >
                {oidcEnabled ? '启用' : '停用'}
              </Typography.Text>
            </div>
          </Card>

          {oidcEnabled ? (
            <Card
              size="small"
              style={{ marginTop: 16 }}
              title={
                <Space size={8}>
                  <span>OIDC 配置</span>
                  <Typography.Text
                    className="mono"
                    type="secondary"
                    style={{ fontWeight: 400, fontSize: tokens.fontSizeSm }}
                  >
                    OIDC / authorization code
                  </Typography.Text>
                </Space>
              }
            >
              <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
                登录时跳转 IdP 完成认证，回调后建立平台会话
              </Typography.Paragraph>
              <Form.Item
                name="providerName"
                label="提供商名称"
                rules={[
                  { required: true, whitespace: true, message: '请输入提供商名称' }
                ]}
              >
                <Input autoComplete="off" placeholder="企业身份平台" />
              </Form.Item>
              <Form.Item
                name="issuerUrl"
                label="Issuer URL"
                rules={[
                  { required: true, message: '请输入 Issuer URL' },
                  { type: 'url', message: '请输入合法的 URL' }
                ]}
              >
                <Input className="mono" autoComplete="off" placeholder="https://idp.example.com" />
              </Form.Item>
              <Form.Item
                name="clientId"
                label="Client ID"
                extra="IdP 侧登记的客户端标识"
                rules={[{ required: true, whitespace: true, message: '请输入 Client ID' }]}
              >
                <Input className="mono" autoComplete="off" />
              </Form.Item>
              <Form.Item
                label={
                  <Space size={8}>
                    <span>Client Secret</span>
                    {settings.hasClientSecret && !rotateRequested ? (
                      <Tag>已配置</Tag>
                    ) : null}
                  </Space>
                }
                extra={
                  rotateRequested
                    ? '请输入 IdP 新签发的 Client Secret，保存后旧值立即失效'
                    : '留空保持不变；如需更换请点击轮换'
                }
              >
                <Space.Compact style={{ width: '100%' }}>
                  <Form.Item
                    name="clientSecret"
                    noStyle
                    rules={
                      secretRequired
                        ? [{ required: true, message: '请输入 Client Secret' }]
                        : []
                    }
                  >
                    <Input.Password
                      className="mono"
                      autoComplete="new-password"
                      placeholder={
                        settings.hasClientSecret && !rotateRequested
                          ? '已配置，留空保持不变'
                          : '请输入 Client Secret'
                      }
                    />
                  </Form.Item>
                  <Button
                    onClick={() => {
                      setRotateRequested(true);
                      form.setFieldValue('clientSecret', '');
                    }}
                  >
                    轮换
                  </Button>
                </Space.Compact>
              </Form.Item>
              <Form.Item label="回调 URL" extra="在 IdP 侧登记该回调地址">
                <Space.Compact style={{ width: '100%' }}>
                  <Input className="mono" readOnly value={settings.callbackUrl} />
                  <Button onClick={copyCallback}>复制</Button>
                </Space.Compact>
              </Form.Item>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  paddingTop: 16,
                  borderTop: `1px solid ${tokens.colorBorder}`
                }}
              >
                <Typography.Text type="secondary">
                  修改后需保存配置才生效
                </Typography.Text>
                <Space>
                  <Button onClick={testConnection} loading={testing}>
                    测试连接
                  </Button>
                  <Button type="primary" htmlType="submit" loading={saving}>
                    保存配置
                  </Button>
                </Space>
              </div>
            </Card>
          ) : null}
        </Form>
      ) : null}
    </div>
  );
}
