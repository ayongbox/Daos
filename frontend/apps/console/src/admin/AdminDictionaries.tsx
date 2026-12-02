import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Form,
  Input,
  Popconfirm,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { EmptyState, SkeletonCard, requiredRule, tokens, ToolbarRow } from '@daos/ui';
import {
  api,
  errorText,
  type DictionaryItemInput,
  type DictionaryView
} from '../api';

interface DictionaryFormValues {
  code: string;
  name: string;
  description?: string;
  enabled: boolean;
}

interface ItemRow extends DictionaryItemInput {
  key: string;
}

type DictSelection = { mode: 'create' } | { mode: 'edit'; code: string } | null;

const ITEM_COLORS = [
  { value: tokens.colorPrimary, label: '蓝' },
  { value: tokens.colorSuccess, label: '绿' },
  { value: tokens.colorWarning, label: '橙' },
  { value: tokens.colorError, label: '红' },
  { value: tokens.colorFieldFamilyRelation, label: '紫' },
  { value: tokens.colorFieldFamilyText, label: '青' },
  { value: tokens.colorFieldFamilySelect, label: '褐' },
  { value: tokens.colorTextSecondary, label: '灰' }
];

function ColorDot({ color }: { color?: string | null }) {
  return (
    <span
      style={{
        display: 'inline-block',
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: color ?? tokens.colorBorder
      }}
    />
  );
}

/** 字典管理：按应用维护数据字典与字典项。 */
export function AdminDictionaries({ appId }: { appId: string }) {
  const { message } = AntApp.useApp();
  const [dictionaries, setDictionaries] = useState<DictionaryView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selection, setSelection] = useState<DictSelection>(null);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [treeFlag, setTreeFlag] = useState(false);
  const [detailForm] = Form.useForm<DictionaryFormValues>();
  const rowKeyRef = useRef(0);

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function openDictionary(dict: DictionaryView) {
    setSelection({ mode: 'edit', code: dict.code });
    setTreeFlag(dict.tree);
    detailForm.setFieldsValue({
      code: dict.code,
      name: dict.name,
      description: dict.description ?? undefined,
      enabled: dict.enabled
    });
    setItems(
      dict.items.map((item) => ({
        key: `item-${item.id}`,
        id: item.id,
        parentId: item.parentId,
        code: item.code,
        label: item.label,
        value: item.value,
        color: item.color,
        icon: item.icon,
        sortOrder: item.sortOrder,
        enabled: item.enabled,
        defaultSelected: item.defaultSelected,
        description: item.description
      }))
    );
  }

  function openCreate() {
    setSelection({ mode: 'create' });
    setTreeFlag(false);
    detailForm.resetFields();
    detailForm.setFieldsValue({ enabled: true });
    setItems([]);
  }

  function clearEditor() {
    setSelection(null);
    detailForm.resetFields();
    setItems([]);
  }

  /** 拉取当前应用的字典列表，并尽量保持当前选中。 */
  function refreshDictionaries(keepCode?: string) {
    setLoading(true);
    return api
      .listDictionaries(appId)
      .then((list) => {
        setDictionaries(list);
        const wanted = keepCode ?? (selection?.mode === 'edit' ? selection.code : undefined);
        const matched = wanted ? list.find((dict) => dict.code === wanted) : undefined;
        if (matched) {
          openDictionary(matched);
        } else {
          clearEditor();
        }
      })
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    clearEditor();
    refreshDictionaries();
    // appId 变化时重新加载当前应用的字典。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);

  function patchItem(key: string, patch: Partial<ItemRow>) {
    setItems((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function addItem() {
    rowKeyRef.current += 1;
    setItems((previous) => [
      ...previous,
      {
        key: `new-${rowKeyRef.current}`,
        code: '',
        label: '',
        value: null,
        sortOrder: previous.length,
        enabled: true,
        defaultSelected: false
      }
    ]);
  }

  function removeItem(key: string) {
    setItems((previous) =>
      previous
        .filter((row) => row.key !== key)
        .map((row, index) => ({ ...row, sortOrder: index }))
    );
  }

  function moveItem(index: number, direction: -1 | 1) {
    setItems((previous) => {
      const target = index + direction;
      if (target < 0 || target >= previous.length) return previous;
      const next = [...previous];
      const current = next[index]!;
      next[index] = next[target]!;
      next[target] = current;
      return next.map((row, order) => ({ ...row, sortOrder: order }));
    });
  }

  function selectDefault(key: string) {
    setItems((previous) =>
      previous.map((row) => ({ ...row, defaultSelected: row.key === key }))
    );
  }

  async function saveDictionary() {
    if (!selection) return;
    let values: DictionaryFormValues;
    try {
      values = await detailForm.validateFields();
    } catch {
      return;
    }
    for (const row of items) {
      if (!row.code.trim() || !row.label.trim()) {
        message.error('请补全字典项的编码与名称');
        return;
      }
    }
    setSaving(true);
    try {
      const code = selection.mode === 'edit' ? selection.code : values.code.trim();
      await api.saveDictionary(appId, code, {
        name: values.name.trim(),
        description: values.description?.trim(),
        tree: treeFlag,
        enabled: values.enabled,
        items: items.map(({ key: _key, ...item }) => item)
      });
      message.success('字典已保存');
      await refreshDictionaries(code);
    } catch (cause) {
      showError(cause);
    } finally {
      setSaving(false);
    }
  }

  async function removeDictionary(code: string) {
    try {
      await api.deleteDictionary(appId, code);
      message.success('字典已删除');
      await refreshDictionaries();
    } catch (cause) {
      showError(cause);
    }
  }

  function colorOptions(current?: string | null) {
    const options: { value: string; label: ReactNode }[] = ITEM_COLORS.map((color) => ({
      value: color.value,
      label: (
        <Space size={6}>
          <ColorDot color={color.value} />
          <span>{color.label}</span>
        </Space>
      )
    }));
    if (current && !ITEM_COLORS.some((color) => color.value === current)) {
      options.push({
        value: current,
        label: (
          <Space size={6}>
            <ColorDot color={current} />
            <span>{current}</span>
          </Space>
        )
      });
    }
    return options;
  }

  const itemColumns: ColumnsType<ItemRow> = [
    {
      title: '选项色',
      width: 110,
      render: (_, row) => (
        <Select
          size="small"
          allowClear
          style={{ width: '100%' }}
          placeholder="无"
          value={row.color ?? undefined}
          options={colorOptions(row.color)}
          onChange={(value) => patchItem(row.key, { color: value ?? null })}
        />
      )
    },
    {
      title: 'label 显示名',
      width: 160,
      render: (_, row) => (
        <Input
          size="small"
          value={row.label}
          placeholder="待处理"
          onChange={(event) => patchItem(row.key, { label: event.target.value })}
        />
      )
    },
    {
      title: 'code 编码',
      width: 160,
      render: (_, row) => (
        <Input
          size="small"
          value={row.code}
          placeholder="pending"
          onChange={(event) => patchItem(row.key, { code: event.target.value })}
        />
      )
    },
    {
      title: '排序',
      width: 110,
      render: (_, row, index) => (
        <Space size={2}>
          <Button
            size="small"
            type="text"
            icon={<ArrowUpOutlined />}
            disabled={index === 0}
            onClick={() => moveItem(index, -1)}
          />
          <Typography.Text type="secondary" style={{ minWidth: 18, textAlign: 'center' }}>
            {index + 1}
          </Typography.Text>
          <Button
            size="small"
            type="text"
            icon={<ArrowDownOutlined />}
            disabled={index === items.length - 1}
            onClick={() => moveItem(index, 1)}
          />
        </Space>
      )
    },
    {
      title: '启用',
      width: 70,
      render: (_, row) => (
        <Switch
          size="small"
          checked={row.enabled}
          onChange={(checked) => patchItem(row.key, { enabled: checked })}
        />
      )
    },
    {
      title: '默认选中',
      width: 100,
      align: 'center',
      render: (_, row) => (
        <Radio checked={row.defaultSelected} onChange={() => selectDefault(row.key)}>
          {row.defaultSelected ? '默认' : null}
        </Radio>
      )
    },
    {
      title: '操作',
      width: 70,
      render: (_, row) => (
        <Button
          className="daos-row-actions"
          size="small"
          type="link"
          danger
          onClick={() => removeItem(row.key)}
        >
          删除
        </Button>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', minWidth: 0 }}>
      <Card
        size="small"
        style={{ width: 260, flex: '0 0 260px' }}
        title={
          <Space size={8}>
            <span>字典</span>
            <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
              {dictionaries.length} 个
            </Typography.Text>
          </Space>
        }
        extra={
          <Button size="small" type="text" onClick={openCreate}>
            新建
          </Button>
        }
        styles={{ body: { padding: dictionaries.length === 0 ? 24 : '4px 8px' } }}
      >
        {loading ? (
          <SkeletonCard rows={3} />
        ) : dictionaries.length === 0 ? (
          <EmptyState compact title="暂无字典" description="点击「新建」创建第一个字典。" />
        ) : (
          <Space direction="vertical" size={0} style={{ width: '100%' }}>
            {dictionaries.map((dict) => (
              <div
                key={dict.id}
                onClick={() => openDictionary(dict)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: tokens.radiusSm,
                  cursor: 'pointer',
                  background:
                    selection?.mode === 'edit' && selection.code === dict.code
                      ? tokens.colorPrimaryBg
                      : undefined,
                  color:
                    selection?.mode === 'edit' && selection.code === dict.code
                      ? tokens.colorPrimary
                      : tokens.colorTextPrimary
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text strong ellipsis style={{ display: 'block', color: 'inherit' }}>
                    {dict.name}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
                    {dict.items.length} 个选项 · {dict.code}
                  </Typography.Text>
                </div>
                {!dict.enabled ? <Tag>停用</Tag> : null}
                <Popconfirm
                  title="删除这个字典？"
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => removeDictionary(dict.code)}
                >
                  <Button
                    className="daos-row-actions"
                    type="text"
                    size="small"
                    danger
                    onClick={(event) => event.stopPropagation()}
                  >
                    删除
                  </Button>
                </Popconfirm>
              </div>
            ))}
          </Space>
        )}
      </Card>

      <Card
        size="small"
        style={{ flex: 1, minWidth: 0 }}
        title={selection ? (selection.mode === 'create' ? '新建字典' : '字典详情') : '字典详情'}
        extra={
          selection ? (
            <Button type="primary" loading={saving} onClick={saveDictionary}>
              保存
            </Button>
          ) : null
        }
      >
        {!selection ? (
          <>
            <Form form={detailForm} style={{ display: 'none' }} />
            <EmptyState title="选择左侧字典或新建字典" />
          </>
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <div>
              <Typography.Text strong>
                {selection.mode === 'edit'
                  ? dictionaries.find((dict) => dict.code === selection.code)?.name ?? selection.code
                  : '新建字典'}
              </Typography.Text>
              <Typography.Text type="secondary" style={{ display: 'block', fontSize: 12 }}>
                {treeFlag ? 'tree' : 'select'} / source=DICT / dictCode=
                {selection.mode === 'edit' ? selection.code : '（保存后生成）'}
              </Typography.Text>
            </div>

            <Form form={detailForm} layout="vertical">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12
                }}
              >
                <Form.Item name="code" label="编码" rules={[requiredRule('请输入字典编码')]}>
                  <Input placeholder="order_status" disabled={selection.mode === 'edit'} />
                </Form.Item>
                <Form.Item name="name" label="名称" rules={[requiredRule('请输入字典名称')]}>
                  <Input placeholder="订单状态" maxLength={40} />
                </Form.Item>
              </div>
              <Form.Item name="description" label="描述">
                <Input.TextArea rows={2} maxLength={200} placeholder="这个字典的用途" />
              </Form.Item>
              <Space size={24}>
                <Form.Item name="enabled" label="启用" valuePropName="checked" style={{ marginBottom: 0 }}>
                  <Switch />
                </Form.Item>
                <Form.Item label="树形字典" style={{ marginBottom: 0 }}>
                  <Switch checked={treeFlag} onChange={setTreeFlag} />
                </Form.Item>
              </Space>
            </Form>

            <div>
              <ToolbarRow
                style={{ marginBottom: 8 }}
                info={
                  <Space size={8}>
                    <Typography.Text strong>字典项</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                      停用后不再可选，历史数据保留
                    </Typography.Text>
                  </Space>
                }
                actions={
                  <Button size="small" onClick={addItem}>
                    添加选项
                  </Button>
                }
              />
              <Table
                rowKey="key"
                size="small"
                pagination={false}
                columns={itemColumns}
                dataSource={items}
                locale={{
                  emptyText: <EmptyState compact title="暂无字典项" />
                }}
              />
            </div>
          </Space>
        )}
      </Card>
    </div>
  );
}
