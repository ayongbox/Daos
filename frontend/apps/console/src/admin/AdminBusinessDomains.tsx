import { useEffect, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Space,
  Table,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EmptyState, ModalForm, SkeletonCard, requiredRule } from '@daos/ui';
import { api, errorText, type BusinessDomainView } from '../api';

interface DomainFormValues {
  code: string;
  name: string;
  sortOrder: number;
}

type DomainModalState =
  | { mode: 'create' }
  | { mode: 'edit'; domain: BusinessDomainView }
  | null;

/** 业务域管理：租户级应用分组维度的增删改；编码创建后不可修改（应用以编码引用）。 */
export function AdminBusinessDomains() {
  const { message, modal } = AntApp.useApp();
  const [domains, setDomains] = useState<BusinessDomainView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalState, setModalState] = useState<DomainModalState>(null);
  const [form] = Form.useForm<DomainFormValues>();

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function refresh() {
    setLoading(true);
    api
      .listBusinessDomains()
      .then((list) => setDomains(list.filter((domain) => !domain.deleted)))
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
  }, []);

  function openCreate() {
    form.resetFields();
    form.setFieldsValue({ sortOrder: 0 });
    setModalState({ mode: 'create' });
  }

  function openEdit(domain: BusinessDomainView) {
    form.setFieldsValue({
      code: domain.code,
      name: domain.name,
      sortOrder: domain.sortOrder
    });
    setModalState({ mode: 'edit', domain });
  }

  async function submit(values: DomainFormValues) {
    if (!modalState) return;
    setSaving(true);
    try {
      if (modalState.mode === 'create') {
        await api.createBusinessDomain({
          code: values.code.trim(),
          name: values.name.trim(),
          sortOrder: values.sortOrder
        });
        message.success('业务域已创建');
      } else {
        await api.updateBusinessDomain(modalState.domain.code, {
          name: values.name.trim(),
          sortOrder: values.sortOrder
        });
        message.success('业务域已保存');
      }
      setModalState(null);
      form.resetFields();
      refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(domain: BusinessDomainView) {
    modal.confirm({
      title: `删除业务域「${domain.name}」？`,
      content: '删除后引用该业务域的应用将暂列未知分组（以编码标识）殿后展示；同编码重新创建后自动归回。',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.deleteBusinessDomain(domain.code);
          message.success('业务域已删除');
          refresh();
        } catch (cause) {
          showError(cause);
        }
      }
    });
  }

  const columns: ColumnsType<BusinessDomainView> = [
    {
      title: '编码',
      dataIndex: 'code',
      width: 220,
      render: (value: string) => (
        <Typography.Text code>{value}</Typography.Text>
      )
    },
    {
      title: '名称',
      dataIndex: 'name',
      render: (value: string) => <Typography.Text>{value}</Typography.Text>
    },
    {
      title: '排序',
      dataIndex: 'sortOrder',
      width: 100,
      render: (value: number) => (
        <Typography.Text type="secondary">{value}</Typography.Text>
      )
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      render: (_, domain) => (
        <Space size={8}>
          <Button type="link" size="small" onClick={() => openEdit(domain)}>
            编辑
          </Button>
          <Button
            type="link"
            size="small"
            danger
            onClick={() => confirmDelete(domain)}
          >
            删除
          </Button>
        </Space>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <Card
        size="small"
        title="业务域列表"
        extra={
          <Button size="small" type="primary" onClick={openCreate}>
            新建业务域
          </Button>
        }
      >
        <Table
          rowKey="code"
          size="small"
          pagination={false}
          loading={loading}
          columns={columns}
          dataSource={domains}
          locale={{
            emptyText: (
              <EmptyState
                compact
                title="还没有业务域"
                description="业务域用于在应用中心对应用分组展示。"
              />
            )
          }}
        />
      </Card>

      <ModalForm
        title={modalState?.mode === 'edit' ? '编辑业务域' : '新建业务域'}
        open={modalState !== null}
        form={form}
        onSubmit={submit}
        onCancel={() => setModalState(null)}
        confirmLoading={saving}
        width={420}
      >
        <Form.Item
          name="code"
          label="编码"
          rules={
            modalState?.mode === 'edit' ? [] : [requiredRule('请输入业务域编码')]
          }
          extra="小写字母、数字与连字符；创建后不可修改。"
        >
          <Input
            placeholder="supply"
            disabled={modalState?.mode === 'edit'}
          />
        </Form.Item>
        <Form.Item name="name" label="名称" rules={[requiredRule('请输入业务域名称')]}>
          <Input placeholder="采购与供应链" maxLength={40} />
        </Form.Item>
        <Form.Item name="sortOrder" label="排序" extra="数值越小越靠前。">
          <InputNumber style={{ width: '100%' }} precision={0} />
        </Form.Item>
      </ModalForm>
    </div>
  );
}
