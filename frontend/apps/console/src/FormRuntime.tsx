import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Divider,
  Form,
  type FormInstance,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { EmptyState, ErrorState, SkeletonCard, SkeletonTable, tokens } from '@daos/ui';
import {
  FormControl,
  SubformEditor,
  isReadonlyNode,
  type DirectoryKind,
  type DirectoryOptionsLoader,
  type FileUploader,
  type FileUrlResolver,
  type RelationOptionsLoader
} from '@daos/renderer';
import { ApiError } from '@daos/sdk';
import type {
  FormScene,
  LinkageAction,
  LinkageCondition,
  LinkageRule,
  ValueType
} from '@daos/metadata';
import {
  api,
  type FormRecordDetail,
  type FormRenderResult,
  type FormSummary,
  type RecordPage,
  type RenderNode
} from './api';

interface LinkageFieldState {
  hidden: boolean;
  required: boolean;
  readonly: boolean;
}

interface LinkageAssignment {
  fieldCode: string;
  value: unknown;
}

const SUPPORTED_CONDITIONS = new Set(['eq', 'ne', 'empty', 'not_empty', 'gt', 'lt']);

function emptyValue(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

function coerceValue(value: unknown, valueType: ValueType): unknown {
  if (value === null || value === undefined) return value;
  if (valueType === 'NUMBER') return Number(value);
  if (valueType === 'BOOLEAN') return value === true || value === 'true';
  return value;
}

function compareOrdered(left: unknown, right: unknown): number {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (!emptyValue(left) && !emptyValue(right) && Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
    return leftNumber - rightNumber;
  }
  return String(left ?? '').localeCompare(String(right ?? ''));
}

function conditionMatches(condition: LinkageCondition, values: Record<string, unknown>): boolean {
  const valueType = condition.valueType ?? 'ANY';
  const left = coerceValue(values[condition.fieldId], valueType);
  const right = coerceValue(
    condition.valueFieldId ? values[condition.valueFieldId] : condition.value,
    valueType
  );
  switch (condition.operator) {
    case 'eq':
      return left === right;
    case 'ne':
      return left !== right;
    case 'empty':
      return emptyValue(left);
    case 'not_empty':
      return !emptyValue(left);
    case 'gt':
      return compareOrdered(left, right) > 0;
    case 'lt':
      return compareOrdered(left, right) < 0;
    default:
      return false;
  }
}

function actionTargetIds(action: LinkageAction): string[] {
  return [...new Set([...(action.fieldId ? [action.fieldId] : []), ...action.targetFieldIds])];
}

/** 计算联动状态并应用赋值动作；只读和必填动作只能恢复后端基线，不能放宽权限。 */
function useLinkage(
  form: FormInstance,
  nodes: RenderNode[],
  formValues: Record<string, unknown>,
  linkages: LinkageRule[],
  scene: FormScene
): Record<string, LinkageFieldState> {
  const fields = useMemo(() => {
    const result = new Map<string, RenderNode>();
    for (const node of nodes) {
      if (typeof node.props.fieldId === 'string') result.set(node.props.fieldId, node);
    }
    return result;
  }, [nodes]);

  const evaluation = useMemo(() => {
    const values: Record<string, unknown> = {};
    const states: Record<string, LinkageFieldState> = {};
    for (const node of nodes) {
      states[node.id] = {
        hidden: node.hidden,
        required: node.required,
        readonly: isReadonlyNode(node)
      };
    }
    for (const [fieldId, node] of fields) {
      if (node.fieldCode) values[fieldId] = formValues[node.fieldCode];
    }

    const assignments: LinkageAssignment[] = [];
    const orderedRules = [...linkages].sort((left, right) => left.priority - right.priority);
    for (const rule of orderedRules) {
      if (!rule.enabled || (rule.scenes.length > 0 && !rule.scenes.includes(scene))) continue;
      if (rule.when.some((condition) => !SUPPORTED_CONDITIONS.has(condition.operator))) continue;
      const matches =
        rule.logic === 'OR'
          ? rule.when.some((condition) => conditionMatches(condition, values))
          : rule.when.every((condition) => conditionMatches(condition, values));
      for (const action of matches ? rule.then : rule.otherwise) {
        for (const targetId of actionTargetIds(action)) {
          const node = fields.get(targetId);
          if (!node?.fieldCode) continue;
          const state = states[node.id];
          if (!state) continue;
          switch (action.action) {
            case 'show':
              state.hidden = node.hidden;
              break;
            case 'hide':
              state.hidden = true;
              break;
            case 'require':
              state.required = true;
              break;
            case 'optional':
              state.required = node.required;
              break;
            case 'readonly':
              state.readonly = true;
              break;
            case 'editable':
              state.readonly = isReadonlyNode(node);
              break;
            case 'set_value':
              assignments.push({ fieldCode: node.fieldCode, value: action.value });
              break;
            case 'clear_value':
              assignments.push({ fieldCode: node.fieldCode, value: undefined });
              break;
          }
        }
      }
    }
    return { states, assignments };
  }, [fields, nodes, formValues, linkages, scene]);

  useEffect(() => {
    for (const assignment of evaluation.assignments) {
      if (Object.is(form.getFieldValue(assignment.fieldCode), assignment.value)) continue;
      form.setFieldValue(assignment.fieldCode, assignment.value);
    }
  }, [form, evaluation]);

  return evaluation.states;
}

function mainFieldNodes(nodes: RenderNode[]): RenderNode[] {
  return nodes.flatMap((node) => {
    if (node.component === 'subform') return [];
    const own = node.fieldCode ? [node] : [];
    return [...own, ...mainFieldNodes(node.children)];
  });
}

function subformNodes(nodes: RenderNode[]): RenderNode[] {
  return nodes.flatMap((node) =>
    node.component === 'subform' ? [node] : subformNodes(node.children)
  );
}

function normalizeValue(component: string, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  // 日期范围提交为 [起, 止] 字符串数组，逐项格式化。
  if (component === 'date_range' && Array.isArray(value)) {
    return value.map((item) => {
      const part = item as { format?: (pattern: string) => string } | null;
      return part?.format ? part.format('YYYY-MM-DD') : item;
    });
  }
  if (typeof value !== 'object') return value;
  const formattable = value as { format?: (pattern: string) => string; toISOString?: () => string };
  if (component === 'date' && formattable.format) {
    return formattable.format('YYYY-MM-DD');
  }
  if (component === 'month' && formattable.format) {
    return formattable.format('YYYY-MM');
  }
  if (component === 'time' && formattable.format) {
    return formattable.format('HH:mm:ss');
  }
  if (formattable.toISOString) {
    return formattable.toISOString();
  }
  return value;
}

/** 把 JSON 字符串还原为数组，解析失败返回 null。 */
function parseJsonArray(raw: string): unknown[] | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** 编辑回填：日期转 picker 值，多选关联/附件把 JSON 字符串还原为数组。 */
function toControlValue(node: RenderNode, raw: unknown): unknown {
  if (raw === null || raw === undefined || raw === '') return raw;
  if (node.component === 'relation' && typeof raw === 'string') {
    return parseJsonArray(raw) ?? raw;
  }
  if (
    (node.component === 'attachment' ||
      node.component === 'image' ||
      node.component === 'image_group') &&
    typeof raw === 'string'
  ) {
    return parseJsonArray(raw) ?? raw;
  }
  if (node.component === 'month' && raw) {
    return dayjs(raw as string | number | Date);
  }
  if (node.component === 'date_range') {
    const items = typeof raw === 'string' ? parseJsonArray(raw) : raw;
    return Array.isArray(items) ? items.map((item) => dayjs(item as string | number | Date)) : raw;
  }
  if ((node.component === 'date' || node.component === 'datetime') && raw) {
    return dayjs(raw as string | number | Date);
  }
  return raw;
}

/** 把记录主表值与子表行转换为 AntD Form 初始值。 */
function initialValues(nodes: RenderNode[], detail: FormRecordDetail): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const node of mainFieldNodes(nodes)) {
    if (node.fieldCode && node.fieldCode in detail.record) {
      values[node.fieldCode] = toControlValue(node, detail.record[node.fieldCode]);
    }
  }
  const subforms: Record<string, Record<string, unknown>[]> = {};
  for (const node of subformNodes(nodes)) {
    subforms[node.id] = (detail.subforms[node.id] ?? []).map((row) => {
      const item: Record<string, unknown> = { ...row };
      for (const child of node.children) {
        if (child.fieldCode && child.fieldCode in row) {
          item[child.fieldCode] = toControlValue(child, row[child.fieldCode]);
        }
      }
      return item;
    });
  }
  values.__subforms = subforms;
  return values;
}

/** 关联记录选项加载器：绑定当前应用后注入 @daos/renderer 控件库。 */
function relationLoader(appId: string): RelationOptionsLoader {
  return (tableCode, fieldCode, keyword) => api.relationOptions(appId, tableCode, fieldCode, keyword);
}

/** 目录选项数据源：成员/部门取自管理接口，角色暂无目录接口返回空。 */
const directoryLoader: DirectoryOptionsLoader = (kind: DirectoryKind) => {
  if (kind === 'member') {
    return api
      .listMembers()
      .then((items) => items.map((item) => ({ value: item.id, label: item.displayName })));
  }
  if (kind === 'department') {
    return api
      .listDepartments()
      .then((items) => items.map((item) => ({ value: item.id, label: item.name })));
  }
  return Promise.resolve([]);
};

/** 附件数据源：上传走应用文件接口，预览/下载走签名链接。 */
function fileUploader(appId: string): FileUploader {
  return (file) => api.uploadFile(appId, file);
}

function fileUrlResolver(appId: string): FileUrlResolver {
  return async (reference) => (await api.signedFileUrl(appId, reference.id)).url;
}

function RecordDetail({
  appId,
  formCode,
  recordId,
  nodes
}: {
  appId: string;
  formCode: string;
  recordId: string;
  nodes: RenderNode[];
}) {
  const [detail, setDetail] = useState<FormRecordDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .formRecord(appId, formCode, recordId)
      .then((value) => {
        if (!cancelled) setDetail(value);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, formCode, recordId]);

  if (loading) return <SkeletonTable rows={2} columns={4} />;
  if (!detail) return <ErrorState compact description="明细加载失败" />;

  const blocks = nodes
    .map((node) => ({ node, rows: detail.subforms[node.id] ?? [] }))
    .filter((block) => block.rows.length > 0);
  if (blocks.length === 0) return <EmptyState compact title="没有明细数据" />;

  return (
    <Space direction="vertical" style={{ width: '100%' }} size={12}>
      {blocks.map(({ node, rows }) => {
        const columns: ColumnsType<Record<string, unknown>> = node.children
          .filter((child) => child.fieldCode)
          .map((child) => {
            const code = child.fieldCode as string;
            return {
              title: child.label ?? code,
              dataIndex: code,
              key: code,
              render: (value: unknown, record: Record<string, unknown>) => {
                const display = record[`${code}_display`];
                if (display !== null && display !== undefined) return String(display);
                if (value === null || value === undefined) return '-';
                return Array.isArray(value) ? value.join('、') : String(value);
              }
            };
          });
        return (
          <div key={node.id}>
            <Typography.Text strong>{node.label ?? '明细'}</Typography.Text>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              scroll={{ x: 600 }}
              columns={columns}
              dataSource={rows}
            />
          </div>
        );
      })}
    </Space>
  );
}

function renderNode(
  node: RenderNode,
  appId: string,
  tableCode: string,
  linkageStates: Record<string, LinkageFieldState>
): ReactNode {
  if (node.component === 'divider') {
    return <Divider key={node.id} style={{ margin: '8px 0' }} />;
  }
  if (node.component === 'static_text') {
    return (
      <Typography.Paragraph key={node.id}>
        {String(node.props.text ?? node.label ?? '')}
      </Typography.Paragraph>
    );
  }
  if (node.component === 'alert') {
    return (
      <Alert key={node.id} type="info" showIcon message={String(node.props.text ?? node.label ?? '')} />
    );
  }
  if (node.component === 'subform') {
    return (
      <div key={node.id} style={{ width: '100%' }}>
        <Typography.Text type="secondary" style={{ fontSize: 12, paddingInline: 8 }}>
          {node.label ?? '明细表'}
        </Typography.Text>
        <SubformEditor
          node={node}
          loadOptions={relationLoader(appId)}
          loadDirectory={directoryLoader}
          uploadFile={fileUploader(appId)}
          fileUrl={fileUrlResolver(appId)}
        />
      </div>
    );
  }
  if (node.children.length > 0) {
    return (
      <div key={node.id} style={{ width: '100%' }}>
        {node.label ? (
          <Typography.Text type="secondary" style={{ fontSize: 12, paddingInline: 8 }}>
            {node.label}
          </Typography.Text>
        ) : null}
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          {node.children.map((child) => renderNode(child, appId, tableCode, linkageStates))}
        </div>
      </div>
    );
  }
  if (!node.fieldCode) return null;
  const state = linkageStates[node.id] ?? {
    hidden: node.hidden,
    required: node.required,
    readonly: isReadonlyNode(node)
  };
  if (state.hidden) return null;
  const label = node.label ?? node.fieldCode;
  return (
    <div
      key={node.id}
      style={{ width: `${Math.min(100, Math.max(8, (node.span / 24) * 100))}%`, paddingInline: 8 }}
    >
      <Form.Item
        name={node.fieldCode}
        label={label}
        required={state.required}
        rules={state.required ? [{ required: true, message: `请填写${label}` }] : undefined}
        style={{ marginBottom: 16 }}
      >
        <FormControl
          node={node}
          tableCode={tableCode}
          readonly={state.readonly}
          loadOptions={relationLoader(appId)}
          loadDirectory={directoryLoader}
          uploadFile={fileUploader(appId)}
          fileUrl={fileUrlResolver(appId)}
        />
      </Form.Item>
    </div>
  );
}

export function FormRuntime({
  appId,
  fixedFormCode,
  recordId,
  embedded = false,
  onSaved
}: {
  appId: string;
  fixedFormCode?: string;
  recordId?: string;
  embedded?: boolean;
  onSaved?: (recordId?: string) => void;
}) {
  const { message } = AntApp.useApp();
  const [forms, setForms] = useState<FormSummary[] | null>(null);
  const [formCode, setFormCode] = useState<string | null>(fixedFormCode ?? null);
  const [result, setResult] = useState<FormRenderResult | null>(null);
  const [records, setRecords] = useState<RecordPage | null>(null);
  const [recordVersion, setRecordVersion] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runtimeForm] = Form.useForm();

  useEffect(() => {
    let cancelled = false;
    setForms(null);
    setFormCode(fixedFormCode ?? null);
    setResult(null);
    setRecords(null);
    api
      .forms(appId)
      .then((value) => {
        if (cancelled) return;
        setForms(value);
        setFormCode(fixedFormCode ?? value[0]?.formCode ?? null);
      })
      .catch((cause) => {
        if (cancelled) return;
        setForms([]);
        showError(cause);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, fixedFormCode]);

  useEffect(() => {
    if (!formCode) {
      setResult(null);
      setRecords(null);
      setRecordVersion(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .renderForm(appId, formCode, recordId ? 'EDIT' : 'CREATE')
      .then(async (value) => {
        if (cancelled) return;
        if (recordId) {
          const detail = await api.formRecord(appId, value.formCode, recordId);
          if (cancelled) return;
          runtimeForm.resetFields();
          setRecordVersion(Number(detail.record.version ?? 0));
          runtimeForm.setFieldsValue(initialValues(value.tree.nodes, detail));
          setRecords(null);
          setResult(value);
          return;
        }
        setResult(value);
        runtimeForm.resetFields();
        setRecordVersion(null);
        if (embedded) {
          setRecords(null);
          return;
        }
        const page = await api.listRecords(appId, value.tableCode);
        if (!cancelled) setRecords(page);
      })
      .catch((cause) => {
        if (!cancelled) showError(cause);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, formCode, recordId, embedded]);

  function showError(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) return;
    message.error(cause instanceof Error ? cause.message : '请求失败');
  }

  const leaves = useMemo(() => (result ? mainFieldNodes(result.tree.nodes) : []), [result]);
  const subLeaves = useMemo(() => (result ? subformNodes(result.tree.nodes) : []), [result]);
  const formValues = (Form.useWatch([], runtimeForm) ?? {}) as Record<string, unknown>;
  const linkages = result?.tree.props?.linkages ?? [];
  const linkageStates = useLinkage(
    runtimeForm,
    leaves,
    formValues,
    linkages,
    result?.tree.scene ?? 'CREATE'
  );

  async function refreshRecords() {
    if (!result || recordId || embedded) return;
    try {
      setRecords(await api.listRecords(appId, result.tableCode));
    } catch (cause) {
      showError(cause);
    }
  }

  async function submit() {
    if (!result) return;
    try {
      const values = (await runtimeForm.validateFields()) as Record<string, unknown>;
      const payload: Record<string, unknown> = {};
      for (const node of leaves) {
        if (!node.fieldCode) continue;
        const state = linkageStates[node.id];
        if (state?.hidden || (state?.readonly ?? isReadonlyNode(node))) continue;
        if (!(node.fieldCode in values)) continue;
        const normalized = normalizeValue(node.component, values[node.fieldCode]);
        payload[node.fieldCode] =
          node.component === 'relation' && Array.isArray(normalized)
            ? JSON.stringify(normalized)
            : normalized;
      }
      const rawSubforms =
        (values.__subforms as Record<string, Record<string, unknown>[]> | undefined) ?? {};
      const subforms: Record<string, Record<string, unknown>[]> = {};
      for (const node of subLeaves) {
        const rows = rawSubforms[node.id] ?? [];
        subforms[node.id] = rows.map((row) => {
          const item: Record<string, unknown> = {};
          for (const child of node.children) {
            if (!child.fieldCode || isReadonlyNode(child)) continue;
            if (!(child.fieldCode in row)) continue;
            const normalized = normalizeValue(child.component, row[child.fieldCode]);
            item[child.fieldCode] =
              child.component === 'relation' && Array.isArray(normalized)
                ? JSON.stringify(normalized)
                : normalized;
          }
          if (row.id !== null && row.id !== undefined) item.id = row.id;
          if (row.version !== null && row.version !== undefined) item.version = row.version;
          return item;
        });
      }
      setSubmitting(true);
      if (recordId) {
        await api.updateFormRecord(appId, result.formCode, recordId, recordVersion ?? 0, {
          values: payload,
          subforms
        });
        message.success('已保存');
        onSaved?.(recordId);
      } else {
        const created = await api.createFormRecord(appId, result.formCode, {
          values: payload,
          subforms
        });
        runtimeForm.resetFields();
        message.success('已提交');
        await refreshRecords();
        onSaved?.(created.id);
      }
    } catch (cause) {
      if (cause instanceof ApiError) {
        showError(cause);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const columns: ColumnsType<Record<string, unknown>> = useMemo(() => {
    const fieldColumns = leaves
      .filter((node) => node.fieldCode)
      .map((node) => {
        const code = node.fieldCode as string;
        return {
          title: node.label ?? code,
          dataIndex: code,
          key: code,
          ellipsis: true,
          render: (value: unknown, record: Record<string, unknown>) => {
            const display = record[`${code}_display`];
            if (display !== null && display !== undefined) return String(display);
            if (value === null || value === undefined) return '-';
            return Array.isArray(value) ? value.join('、') : String(value);
          }
        };
      });
    return [
      ...fieldColumns,
      { title: 'ID', dataIndex: 'id', key: 'id', width: 180, ellipsis: true },
      {
        title: '操作',
        key: '__actions',
        width: 80,
        render: (_: unknown, record: Record<string, unknown>) => (
          <Popconfirm
            title="删除记录？子表明细会一并删除"
            onConfirm={() => removeRecord(record)}
          >
            <Button type="link" danger size="small">
              删除
            </Button>
          </Popconfirm>
        )
      }
    ];
  }, [leaves]);

  async function removeRecord(record: Record<string, unknown>) {
    if (!result) return;
    try {
      await api.deleteFormRecord(
        appId,
        result.formCode,
        String(record.id),
        Number(record.version ?? 0)
      );
      message.success('已删除');
      await refreshRecords();
    } catch (cause) {
      showError(cause);
    }
  }

  if (forms === null) {
    return <SkeletonCard rows={3} />;
  }

  if (forms.length === 0 && !fixedFormCode) {
    return (
      <Card>
        <EmptyState
          title="还没有已发布的表单"
          description="请先在「表单设计」中创建并发布。"
        />
      </Card>
    );
  }

  return (
    <Space direction="vertical" style={{ width: '100%' }} size={16}>
      {embedded ? null : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '10px 16px',
            background: tokens.colorBgContainer,
            borderRadius: tokens.radiusMd
          }}
        >
          <Space size={8}>
            <Typography.Text strong>{fixedFormCode ? result?.displayName ?? '表单运行' : '表单运行'}</Typography.Text>
            {fixedFormCode ? null : (
              <Select
                style={{ minWidth: 200 }}
                value={formCode ?? undefined}
                options={forms.map((item) => ({ value: item.formCode, label: item.displayName }))}
                onChange={setFormCode}
              />
            )}
            {result ? <Tag style={{ marginInlineEnd: 0 }}>{result.tableCode}</Tag> : null}
          </Space>
          <Button onClick={refreshRecords} disabled={!result} loading={loading}>
            刷新数据
          </Button>
        </div>
      )}

      <Card size="small" title={result?.displayName ?? '表单'} loading={loading && !result}>
        {result ? (
          <Form form={runtimeForm} layout="vertical" requiredMark>
            <div style={{ display: 'flex', flexWrap: 'wrap' }}>
              {result.tree.nodes.map((node) =>
                renderNode(node, appId, result.tableCode, linkageStates)
              )}
            </div>
            <Divider style={{ margin: '4px 0 16px' }} />
            <Space>
              <Button type="primary" onClick={submit} loading={submitting}>
                {recordId ? '保存' : '提交'}
              </Button>
              {recordId ? null : (
                <Button onClick={() => runtimeForm.resetFields()}>重置</Button>
              )}
            </Space>
          </Form>
        ) : (
          <EmptyState compact title="选择表单后开始填写" />
        )}
      </Card>

      {recordId || embedded ? null : (
        <Card
          size="small"
          title={`最近记录${records ? ` · ${records.total}` : ''}`}
          extra={
            <Button size="small" type="text" onClick={refreshRecords} disabled={!result}>
              刷新
            </Button>
          }
        >
          <Table
            rowKey="id"
            size="small"
            loading={loading}
            pagination={false}
            scroll={{ x: 720 }}
            columns={columns}
            dataSource={records?.records ?? []}
            locale={{ emptyText: '还没有记录' }}
            expandable={
              subLeaves.length > 0 && result
                ? {
                    expandedRowRender: (record: Record<string, unknown>) => (
                      <RecordDetail
                        appId={appId}
                        formCode={result.formCode}
                        recordId={String(record.id)}
                        nodes={subLeaves}
                      />
                    )
                  }
                : undefined
            }
          />
        </Card>
      )}
    </Space>
  );
}
