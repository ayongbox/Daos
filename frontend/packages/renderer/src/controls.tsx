import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Cascader,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Rate,
  Select,
  Space,
  Switch,
  Table,
  TimePicker,
  TreeSelect,
  Typography,
  Upload
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { isReadonlyNode } from './registry';
import type { FileReference, RelationOption, RenderNode } from './index';

/** 关联记录选项加载器：由宿主注入数据源（如控制台 api.relationOptions）。 */
export type RelationOptionsLoader = (
  tableCode: string,
  fieldCode: string,
  keyword: string
) => Promise<RelationOption[]>;

/** 目录选项加载器：成员/部门/角色选项由宿主注入数据源（如控制台 api.listMembers）。 */
export type DirectoryKind = 'member' | 'department' | 'role';
export type DirectoryOptionsLoader = (kind: DirectoryKind) => Promise<RelationOption[]>;

/** 附件上传器：由宿主注入数据源（如控制台 api.uploadFile），返回文件引用。 */
export type FileUploader = (file: File) => Promise<FileReference>;

/** 文件链接解析器：把文件引用解析为可预览/下载的 URL（如签名下载链接）。 */
export type FileUrlResolver = (ref: FileReference) => Promise<string> | string;

export interface FormControlProps {
  node: RenderNode;
  /** 节点所属数据表编码，关联记录控件据此加载选项。 */
  tableCode: string;
  /** 覆盖默认只读；缺省取节点自身与组件默认只读。 */
  readonly?: boolean;
  /** 关联记录选项加载器，由宿主注入数据源。 */
  loadOptions?: RelationOptionsLoader;
  /** 成员/部门/角色选项加载器，由宿主注入数据源。 */
  loadDirectory?: DirectoryOptionsLoader;
  /** 附件上传器，由宿主注入数据源。 */
  uploadFile?: FileUploader;
  /** 文件链接解析器，由宿主注入数据源。 */
  fileUrl?: FileUrlResolver;
  /** 由 Form.Item 注入的表单值与变更回调。 */
  value?: unknown;
  onChange?: (value: unknown) => void;
}

function optionsOf(node: RenderNode): Array<{ label: string; value: string }> {
  const options = node.props.options;
  if (!Array.isArray(options)) return [];
  return options.filter(
    (item): item is { label: string; value: string } =>
      typeof item === 'object' && item !== null && 'label' in item && 'value' in item
  );
}

function RelationSelect({
  node,
  tableCode,
  readonly,
  loadOptions,
  value,
  onChange
}: {
  node: RenderNode;
  tableCode: string;
  readonly: boolean;
  loadOptions?: RelationOptionsLoader;
  value?: unknown;
  onChange?: (value: unknown) => void;
}) {
  const [options, setOptions] = useState<RelationOption[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fieldCode = node.fieldCode ?? '';
  const multiple = node.props.multiple === true;
  const placeholder =
    typeof node.props.placeholder === 'string' ? node.props.placeholder : '搜索并选择关联记录';

  function load(keyword = '') {
    if (!fieldCode || !loadOptions) return;
    setLoading(true);
    loadOptions(tableCode, fieldCode, keyword)
      .then(setOptions)
      .catch(() => setOptions([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableCode, fieldCode]);

  return (
    <Select
      mode={multiple ? 'multiple' : undefined}
      allowClear
      showSearch
      filterOption={false}
      loading={loading}
      disabled={readonly}
      placeholder={placeholder}
      options={options}
      value={value as string | string[] | undefined}
      onChange={(next) => onChange?.(next)}
      onSearch={(text) => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => load(text), 300);
      }}
    />
  );
}

/** 级联/树选择的嵌套选项，来自节点 props.options（支持 children 嵌套）。 */
interface TreeOption {
  label: string;
  value: string;
  children?: TreeOption[];
}

function treeOptionsOf(node: RenderNode): TreeOption[] {
  const raw = node.props.options;
  if (!Array.isArray(raw)) return [];
  const walk = (items: unknown[]): TreeOption[] =>
    items.flatMap((item) => {
      if (typeof item !== 'object' || item === null || !('value' in item)) return [];
      const record = item as { label?: unknown; value: unknown; children?: unknown };
      const label = typeof record.label === 'string' ? record.label : String(record.value);
      const children = Array.isArray(record.children) ? walk(record.children) : undefined;
      return [
        {
          label,
          value: String(record.value),
          ...(children && children.length > 0 ? { children } : {})
        }
      ];
    });
  return walk(raw);
}

/** TreeOption → TreeSelect 树节点（title/value/children 结构）。 */
interface TreeSelectNode {
  title: string;
  value: string;
  children?: TreeSelectNode[];
}

function toTreeData(option: TreeOption): TreeSelectNode {
  return {
    title: option.label,
    value: option.value,
    ...(option.children ? { children: option.children.map(toTreeData) } : {})
  };
}

/** 成员/部门/角色选择：选项由目录加载器注入，未注入时退回节点自带选项。 */
function DirectorySelect({
  kind,
  multiple,
  fallback,
  readonly,
  placeholder,
  loadDirectory,
  value,
  onChange
}: {
  kind: DirectoryKind;
  multiple?: boolean;
  fallback: Array<{ label: string; value: string }>;
  readonly: boolean;
  placeholder?: string;
  loadDirectory?: DirectoryOptionsLoader;
  value?: unknown;
  onChange?: (value: unknown) => void;
}) {
  const [options, setOptions] = useState<RelationOption[] | null>(null);

  useEffect(() => {
    if (!loadDirectory) return;
    let cancelled = false;
    loadDirectory(kind)
      .then((items) => {
        if (!cancelled) setOptions(items);
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      });
    return () => {
      cancelled = true;
    };
    // 加载器由宿主注入，按 kind 变化重新加载即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  return (
    <Select
      mode={multiple ? 'multiple' : undefined}
      allowClear
      showSearch
      optionFilterProp="label"
      disabled={readonly}
      placeholder={placeholder}
      options={options ?? fallback}
      value={value as string | string[] | undefined}
      onChange={(next) => onChange?.(next)}
    />
  );
}

function isFileReference(value: unknown): value is FileReference {
  return typeof value === 'object' && value !== null && 'id' in value && 'fileName' in value;
}

/** 文件引用 → 预览/下载 URL 的解析缓存，避免重复请求签名链接。 */
function useFileLinks(files: FileReference[], fileUrl?: FileUrlResolver): Record<string, string> {
  const [links, setLinks] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!fileUrl) return;
    let cancelled = false;
    for (const file of files) {
      if (file.id in links) continue;
      Promise.resolve(fileUrl(file))
        .then((url) => {
          if (!cancelled) setLinks((prev) => ({ ...prev, [file.id]: url }));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, fileUrl]);

  return links;
}

/** 附件/图片上传：值为文件引用数组，上传与链接解析均由宿主注入。 */
function UploadControl({
  component,
  readonly,
  uploadFile,
  fileUrl,
  value,
  onChange
}: {
  component: RenderNode['component'];
  readonly: boolean;
  uploadFile?: FileUploader;
  fileUrl?: FileUrlResolver;
  value?: unknown;
  onChange?: (value: unknown) => void;
}) {
  const files = useMemo(
    () => (Array.isArray(value) ? value.filter(isFileReference) : []),
    [value]
  );
  const links = useFileLinks(files, fileUrl);
  const imageMode = component === 'image' || component === 'image_group';

  return (
    <Upload
      listType={imageMode ? 'picture-card' : 'text'}
      multiple={component !== 'image'}
      maxCount={component === 'image' ? 1 : undefined}
      disabled={readonly || !uploadFile}
      fileList={files.map((file) => ({
        uid: file.id,
        name: file.fileName,
        status: 'done' as const,
        size: file.size,
        url: links[file.id],
        thumbUrl: imageMode ? links[file.id] : undefined
      }))}
      customRequest={async ({ file, onSuccess, onError }) => {
        try {
          const reference = await uploadFile!(file as File);
          onChange?.([...files, reference]);
          onSuccess?.(reference);
        } catch (error) {
          onError?.(error as Error);
        }
      }}
      onRemove={(item) => onChange?.(files.filter((file) => file.id !== item.uid))}
    >
      {readonly || !uploadFile ? null : imageMode ? (
        <Typography.Text type="secondary">+ 上传</Typography.Text>
      ) : (
        <Button>选择文件</Button>
      )}
    </Upload>
  );
}

/** 只读值展示：计算字段与系统字段的纯文本呈现，不渲染输入控件。 */
function ReadonlyText({ value }: { value?: unknown }) {
  const text =
    value === null || value === undefined || value === ''
      ? '-'
      : Array.isArray(value)
        ? value.join('、')
        : String(value);
  return <Typography.Text>{text}</Typography.Text>;
}

/** 表单控件库：渲染树节点 → AntD 表单控件的唯一映射。 */
export function FormControl({
  node,
  tableCode,
  readonly = isReadonlyNode(node),
  loadOptions,
  loadDirectory,
  uploadFile,
  fileUrl,
  value,
  onChange
}: FormControlProps) {
  const disabled = readonly;
  const placeholder = typeof node.props.placeholder === 'string' ? node.props.placeholder : undefined;
  const options = optionsOf(node);
  // Form.Item 以 value/onChange 注入表单绑定；文本类控件底层 onChange 透传事件对象，
  // 统一解包为纯值再回调，兼容 Form.Item 与设计器条件行里的受控绑定。
  const bound = { value, onChange } as any;
  const text = { value: value as string, onChange: (event: { target: { value: string } }) => onChange?.(event.target.value) };

  switch (node.component) {
    case 'textarea':
    case 'richtext':
      return <Input.TextArea rows={3} disabled={disabled} placeholder={placeholder} {...text} />;
    case 'number':
    case 'currency':
    case 'percent':
    case 'progress':
      return <InputNumber style={{ width: '100%' }} disabled={disabled} placeholder={placeholder} {...bound} />;
    case 'select':
      return options.length > 0 ? (
        <Select allowClear disabled={disabled} placeholder={placeholder} options={options} {...bound} />
      ) : (
        <Input disabled={disabled} placeholder={placeholder} {...bound} />
      );
    case 'multi_select':
      return options.length > 0 ? (
        <Select mode="multiple" allowClear disabled={disabled} placeholder={placeholder} options={options} {...bound} />
      ) : (
        <Select mode="tags" disabled={disabled} placeholder={placeholder} {...bound} />
      );
    case 'radio':
      return <Select allowClear disabled={disabled} placeholder={placeholder} options={options} {...bound} />;
    case 'checkbox':
      return (
        <Select mode="multiple" allowClear disabled={disabled} placeholder={placeholder} options={options} {...bound} />
      );
    case 'switch':
      return <Switch disabled={disabled} checked={value === true} onChange={(next) => onChange?.(next)} />;
    case 'date':
      return <DatePicker style={{ width: '100%' }} disabled={disabled} {...bound} />;
    case 'datetime':
      return <DatePicker style={{ width: '100%' }} showTime disabled={disabled} {...bound} />;
    case 'time':
      return <TimePicker style={{ width: '100%' }} disabled={disabled} {...bound} />;
    case 'month':
      return <DatePicker style={{ width: '100%' }} picker="month" disabled={disabled} {...bound} />;
    case 'date_range':
      return <DatePicker.RangePicker style={{ width: '100%' }} disabled={disabled} {...bound} />;
    case 'password':
      return <Input.Password disabled={disabled} placeholder={placeholder} {...text} />;
    case 'cascader':
      return (
        <Cascader allowClear disabled={disabled} placeholder={placeholder} options={treeOptionsOf(node)} {...bound} />
      );
    case 'tree_select':
      return (
        <TreeSelect
          allowClear
          disabled={disabled}
          placeholder={placeholder}
          treeData={treeOptionsOf(node).map(toTreeData)}
          {...bound}
        />
      );
    case 'member':
    case 'member_multi':
    case 'department':
    case 'department_multi':
    case 'role_select':
      return (
        <DirectorySelect
          kind={
            node.component === 'member' || node.component === 'member_multi'
              ? 'member'
              : node.component === 'role_select'
                ? 'role'
                : 'department'
          }
          multiple={node.component === 'member_multi' || node.component === 'department_multi'}
          fallback={options}
          readonly={disabled}
          placeholder={placeholder}
          loadDirectory={loadDirectory}
          value={value}
          onChange={onChange}
        />
      );
    case 'attachment':
    case 'image':
    case 'image_group':
      return (
        <UploadControl
          component={node.component}
          readonly={disabled}
          uploadFile={uploadFile}
          fileUrl={fileUrl}
          value={value}
          onChange={onChange}
        />
      );
    case 'rollup':
    case 'formula':
    case 'auto_number':
    case 'creator':
    case 'create_time':
    case 'modifier':
    case 'modify_time':
    case 'record_id':
      return <ReadonlyText value={value} />;
    case 'rating':
      return <Rate disabled={disabled} {...bound} />;
    case 'relation':
      return (
        <RelationSelect
          node={node}
          tableCode={tableCode}
          readonly={readonly}
          loadOptions={loadOptions}
          value={value}
          onChange={onChange}
        />
      );
    default:
      return <Input disabled={disabled} placeholder={placeholder} {...text} />;
  }
}

/** 子表单编辑器：行数据挂在表单值 __subforms[node.id] 下，与运行时提交约定一致。 */
export function SubformEditor({
  node,
  loadOptions,
  loadDirectory,
  uploadFile,
  fileUrl
}: {
  node: RenderNode;
  loadOptions?: RelationOptionsLoader;
  loadDirectory?: DirectoryOptionsLoader;
  uploadFile?: FileUploader;
  fileUrl?: FileUrlResolver;
}) {
  const childTableCode = typeof node.props.tableCode === 'string' ? node.props.tableCode : '';
  const allowAdd = node.props.allowAdd !== false;
  const allowDelete = node.props.allowDelete !== false;
  const minRows = typeof node.props.minRows === 'number' ? node.props.minRows : 0;
  const maxRows = typeof node.props.maxRows === 'number' ? node.props.maxRows : 200;
  const showRowNumber = node.props.showRowNumber !== false;
  const columns = node.children.filter((child) => child.fieldCode);

  return (
    <Form.List name={[ '__subforms', node.id ]}>
      {(rows, { add, remove }) => {
        const tableColumns: ColumnsType<{ key: number; name: number }> = [
          ...(showRowNumber
            ? [
                {
                  title: '#',
                  key: '__index',
                  width: 48,
                  render: (_: unknown, __: { key: number; name: number }, index: number) => index + 1
                }
              ]
            : []),
          ...columns.map((child) => ({
            title: child.label ?? child.fieldCode,
            key: child.id,
            render: (_: unknown, row: { key: number; name: number }) => (
              <Form.Item name={[row.name, child.fieldCode as string]} noStyle>
                <FormControl
                  node={child}
                  tableCode={childTableCode}
                  loadOptions={loadOptions}
                  loadDirectory={loadDirectory}
                  uploadFile={uploadFile}
                  fileUrl={fileUrl}
                />
              </Form.Item>
            )
          })),
          ...(allowDelete
            ? [
                {
                  title: '',
                  key: '__actions',
                  width: 64,
                  render: (_: unknown, row: { key: number; name: number }) => (
                    <Button type="link" danger size="small" onClick={() => remove(row.name)}>
                      删除
                    </Button>
                  )
                }
              ]
            : [])
        ];

        return (
          <div style={{ width: '100%', paddingInline: 8, marginBottom: 16 }}>
            <Table
              rowKey="key"
              size="small"
              pagination={false}
              scroll={{ x: 600 }}
              dataSource={rows}
              columns={tableColumns}
              locale={{ emptyText: '暂无明细' }}
            />
            <Space style={{ marginTop: 8 }}>
              {allowAdd ? (
                <Button size="small" onClick={() => add()} disabled={rows.length >= maxRows}>
                  新增行
                </Button>
              ) : null}
              {minRows > 0 ? (
                <Typography.Text type="secondary">至少 {minRows} 行</Typography.Text>
              ) : null}
              {rows.length >= maxRows ? (
                <Typography.Text type="secondary">最多 {maxRows} 行</Typography.Text>
              ) : null}
            </Space>
          </div>
        );
      }}
    </Form.List>
  );
}
