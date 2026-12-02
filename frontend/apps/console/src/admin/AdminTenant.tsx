import { useEffect, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Col,
  Form,
  Input,
  Row,
  Select,
  Space,
  Typography
} from 'antd';
import { ErrorState, PageHeader, SkeletonCard, tokens } from '@daos/ui';
import { api, errorText, type TenantSettingsView } from '../api';

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Shanghai', label: 'Asia/Shanghai' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo' },
  { value: 'Europe/London', label: 'Europe/London' },
  { value: 'America/New_York', label: 'America/New_York' }
];

const LANGUAGE_OPTIONS = [
  { value: '简体中文', label: '简体中文' },
  { value: 'English', label: 'English' }
];

interface TenantFormValues {
  name: string;
  timezone: string;
  language: string;
}

/** 租户设置：基础信息真实读写，配额档位只读展示。 */
export function AdminTenant() {
  const { message } = AntApp.useApp();
  const [settings, setSettings] = useState<TenantSettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<TenantFormValues>();

  function load() {
    setLoading(true);
    setError(null);
    api
      .tenantSettings()
      .then((value) => {
        setSettings(value);
        form.setFieldsValue({
          name: value.name,
          timezone: value.timezone,
          language: value.language
        });
      })
      .catch((cause) => setError(errorText(cause) || '租户设置加载失败'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // 平台级设置，只在进入页面时加载一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(values: TenantFormValues) {
    setSaving(true);
    try {
      const updated = await api.saveTenantSettings({
        name: values.name.trim(),
        timezone: values.timezone,
        language: values.language
      });
      setSettings(updated);
      form.setFieldsValue({
        name: updated.name,
        timezone: updated.timezone,
        language: updated.language
      });
      message.success('租户设置已保存');
    } catch (cause) {
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setSaving(false);
    }
  }

  const quota = settings?.quota;
  const quotaItems = quota
    ? [
        { label: '档位', value: `${quota.edition} · ${quota.tier}` },
        { label: '扩展', value: quota.extensions },
        { label: '部署', value: quota.deployment }
      ]
    : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader
        title="租户设置"
        description={
          settings ? `${settings.name} · ${settings.tenantId}` : '租户基础配置'
        }
      />

      {loading && !settings ? (
        <Card size="small">
          <SkeletonCard rows={4} />
        </Card>
      ) : error && !settings ? (
        <Card size="small">
          <ErrorState title="租户设置加载失败" description={error} onRetry={load} />
        </Card>
      ) : settings ? (
        <>
          <Card
            size="small"
            title={
              <Space size={8}>
                <span>基础信息</span>
                <Typography.Text
                  className="mono"
                  type="secondary"
                  style={{ fontWeight: 400, fontSize: tokens.fontSizeSm }}
                >
                  tenant / {settings.tenantId}
                </Typography.Text>
              </Space>
            }
          >
            <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
              租户基础配置，作用于本租户下所有应用
            </Typography.Paragraph>
            <Form
              form={form}
              layout="vertical"
              requiredMark={false}
              onFinish={save}
              disabled={saving}
            >
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    name="name"
                    label="租户名称"
                    rules={[
                      { required: true, whitespace: true, message: '请输入租户名称' },
                      { max: 60, message: '租户名称不能超过 60 个字符' }
                    ]}
                  >
                    <Input maxLength={60} autoComplete="off" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="租户标识" extra="创建后不可改，对应数据模型 tenant_id">
                    <Input className="mono" readOnly value={settings.tenantId} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="timezone"
                    label="时区"
                    extra="datetime 字段默认时区取此值"
                    rules={[{ required: true, message: '请选择时区' }]}
                  >
                    <Select options={TIMEZONE_OPTIONS} />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="language"
                    label="默认语言"
                    rules={[{ required: true, message: '请选择默认语言' }]}
                  >
                    <Select options={LANGUAGE_OPTIONS} />
                  </Form.Item>
                </Col>
              </Row>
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
                <Typography.Text type="secondary">修改后需保存生效</Typography.Text>
                <Button type="primary" htmlType="submit" loading={saving}>
                  保存配置
                </Button>
              </div>
            </Form>
          </Card>

          <Card
            size="small"
            title={
              <Space size={8}>
                <span>配额档位</span>
                <Typography.Text
                  className="mono"
                  type="secondary"
                  style={{ fontWeight: 400, fontSize: tokens.fontSizeSm }}
                >
                  DatabasePlacement
                </Typography.Text>
              </Space>
            }
          >
            <Typography.Text type="secondary">当前档位只读</Typography.Text>
            <div style={{ display: 'flex', alignItems: 'stretch', marginTop: 12 }}>
              {quotaItems.map((item, index) => (
                <div
                  key={item.label}
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    paddingLeft: index === 0 ? 0 : 16,
                    borderLeft:
                      index === 0 ? 'none' : `1px solid ${tokens.colorBorder}`
                  }}
                >
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: tokens.fontSizeSm }}
                  >
                    {item.label}
                  </Typography.Text>
                  <Typography.Text>{item.value}</Typography.Text>
                </div>
              ))}
            </div>
          </Card>

          <Alert
            type="info"
            showIcon
            message="租户档位与跨租户治理为 Plus 预留（数据模型已带 tenant_id）"
          />
        </>
      ) : null}
    </div>
  );
}
