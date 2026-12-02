import { useEffect, useMemo, useRef, useState } from 'react';
import { App as AntApp, Button, Card, Input, Modal, Steps, Typography } from 'antd';
import {
  AppstoreOutlined,
  CheckOutlined,
  FileTextOutlined,
  UploadOutlined
} from '@ant-design/icons';
import { FIELD_TYPE_LABELS } from '@daos/metadata';
import type { SchemaApp } from '@daos/metadata';
import { AppIcon, IconPicker, LabeledSelect, appIconLabel, tokens } from '@daos/ui';
import {
  api,
  errorText,
  type AppSummary,
  type BusinessDomainView,
  type FieldTypeTemplate
} from '../../api';
import { newTable } from '../../shared/schemaFactory';
import {
  APP_TEMPLATES,
  buildTables,
  familyColor,
  parseImport,
  scaffoldTables,
  summarizeTemplate,
  CODE_RE,
  FAMILY_LABEL,
  type ImportResult
} from './wizardTemplates';
import { ErrorText, FieldLabel, HintText, ImportRow, ResultDivider } from './WizardFields';

const MONO = tokens.fontFamilyMono;

export type CreateSource = 'blank' | 'template' | 'import';

export function AppCreateWizard({
  open,
  apps,
  fieldTypes,
  onCancel,
  onCreated,
  initialStep = 0,
  initialSource = 'template'
}: {
  open: boolean;
  apps: AppSummary[];
  fieldTypes: FieldTypeTemplate[];
  onCancel: () => void;
  onCreated: (app: AppSummary) => void;
  /** 从应用设置「导入元数据」进入时直接定位到数据起点步骤。 */
  initialStep?: number;
  initialSource?: CreateSource;
}) {
  const { message } = AntApp.useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [icon, setIcon] = useState('DatabaseOutlined');
  const [domain, setDomain] = useState('');
  const [domains, setDomains] = useState<BusinessDomainView[]>([]);
  const [source, setSource] = useState<CreateSource>('template');
  const [templateKey, setTemplateKey] = useState(APP_TEMPLATES[0]!.key);
  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [nameTouched, setNameTouched] = useState(false);
  const [codeTouched, setCodeTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setName('');
    setCode('');
    setIcon('DatabaseOutlined');
    setDomain('');
    api
      .listBusinessDomains()
      .then((list) => setDomains(list.filter((item) => !item.deleted)))
      .catch(() => setDomains([]));
    setSource(initialSource);
    setTemplateKey(APP_TEMPLATES[0]!.key);
    setImportText('');
    setImportFileName(null);
    setImportResult(null);
    setNameTouched(false);
    setCodeTouched(false);
    setSubmitting(false);
  }, [open, initialStep, initialSource]);

  const knownTypes = useMemo(() => {
    const types = new Set<string>(Object.keys(FIELD_TYPE_LABELS));
    for (const template of fieldTypes) types.add(template.logicalType);
    return types;
  }, [fieldTypes]);

  const trimmedName = name.trim();
  const trimmedCode = code.trim();
  const nameError = trimmedName ? null : '请填写应用名';
  const codeError = !trimmedCode
    ? '请填写应用 code'
    : !CODE_RE.test(trimmedCode)
      ? /[A-Z]/.test(trimmedCode)
        ? 'code 只能包含小写字母、数字和下划线'
        : trimmedCode.length > 40
          ? 'code 最长 40 个字符'
          : 'code 只能包含小写字母、数字和下划线'
      : apps.some((app) => app.code.toLowerCase() === trimmedCode.toLowerCase())
        ? '应用编码已存在'
        : null;
  const showNameError = nameTouched && nameError !== null;
  const showCodeError = (codeTouched || trimmedCode !== '') && codeError !== null;

  const selectedTemplate =
    APP_TEMPLATES.find((template) => template.key === templateKey) ?? APP_TEMPLATES[0]!;
  const templateStats = useMemo(() => summarizeTemplate(selectedTemplate.tables), [selectedTemplate]);

  function runParse(): ImportResult {
    const result = parseImport(importText, knownTypes);
    setImportResult(result);
    return result;
  }

  function goNext() {
    if (step === 0) {
      setNameTouched(true);
      setCodeTouched(true);
      if (nameError || codeError) return;
      setStep(1);
      return;
    }
    if (step === 1) {
      if (source === 'import') {
        const result = runParse();
        if (!result.ok) return;
      }
      setStep(2);
    }
  }

  async function readFile(file: File) {
    try {
      const text = await file.text();
      setImportText(text);
      setImportFileName(file.name);
      setImportResult(null);
    } catch {
      message.error('读取文件失败，请重新选择');
    }
  }

  async function create() {
    // 从设置页可直接跳到数据起点，基本信息仍需补全后才能创建。
    if (nameError || codeError) {
      setNameTouched(true);
      setCodeTouched(true);
      setStep(0);
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createApp({
        code: trimmedCode,
        displayName: trimmedName,
        icon,
        domain: domain || undefined
      });
      const base = await api.draft(created.id);
      let next: SchemaApp = { ...base, views: base.views ?? [], menus: base.menus ?? [] };

      if (source === 'blank') {
        next = { ...next, tables: [newTable(created.id, 'main', '数据表', 0)] };
      } else {
        const defs = source === 'template' ? selectedTemplate.tables : importResult?.tables ?? [];
        const tables = buildTables(created.id, defs, fieldTypes);
        next = scaffoldTables({ ...next, tables }, tables, true, true);
      }

      await api.saveDraft(created.id, next);
      onCreated(created);
    } catch (cause) {
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setSubmitting(false);
    }
  }

  const generatedText =
    source === 'blank'
      ? '1 张空白表'
      : source === 'template'
        ? `${templateStats.tables} 张表、${templateStats.fields} 个字段`
        : importResult
          ? `${importResult.tableCount} 张表、${importResult.fieldCount} 个字段`
          : '以导入解析结果为准';
  const sourceText =
    source === 'blank'
      ? '空白开始'
      : source === 'template'
        ? `从模板（${selectedTemplate.name}）`
        : '导入元数据';

  return (
    <Modal
      title="新建应用"
      open={open}
      width={720}
      onCancel={onCancel}
      maskClosable={!submitting}
      styles={{
        body: {
          padding: '20px 28px 24px',
          maxHeight: 'calc(100vh - 240px)',
          overflowY: 'auto'
        }
      }}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button onClick={onCancel}>取消</Button>
          <div style={{ flex: 1 }} />
          {step > 0 ? <Button onClick={() => setStep(step - 1)}>上一步</Button> : null}
          {step < 2 ? (
            <Button type="primary" onClick={goNext}>
              下一步
            </Button>
          ) : (
            <Button type="primary" loading={submitting} onClick={create}>
              创建应用
            </Button>
          )}
        </div>
      }
    >
      <Steps
        size="small"
        current={step}
        style={{ marginBottom: 24 }}
        items={[{ title: '基本信息' }, { title: '数据起点' }, { title: '完成' }]}
      />

      {step === 0 ? (
        <div>
          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="应用名" required />
            <Input
              value={name}
              status={showNameError ? 'error' : undefined}
              placeholder="例如：采购管理"
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setNameTouched(true)}
            />
            {showNameError ? <ErrorText>{nameError!}</ErrorText> : null}
          </div>

          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="应用 code" required />
            <Input
              value={code}
              status={showCodeError ? 'error' : undefined}
              placeholder="app_example"
              spellCheck={false}
              autoComplete="off"
              style={{ fontFamily: MONO, fontSize: 13 }}
              onChange={(event) => setCode(event.target.value)}
              onBlur={() => setCodeTouched(true)}
            />
            {showCodeError ? (
              <ErrorText>{codeError!}</ErrorText>
            ) : (
              <HintText>
                格式{' '}
                <code
                  style={{
                    fontFamily: MONO,
                    fontSize: tokens.fontSizeSm,
                    background: tokens.colorFillTertiary,
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusSm,
                    padding: '0 5px',
                    color: tokens.colorTextPrimary
                  }}
                >
                  [a-z0-9_]{'{1,40}'}
                </code>
                ，发布后不可改
              </HintText>
            )}
          </div>

          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="图标" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <IconPicker value={icon} onChange={setIcon} />
              <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                当前图标
                <span style={{ marginLeft: 4, color: tokens.colorTextPrimary, fontWeight: 500 }}>
                  {appIconLabel(icon)}
                </span>
              </span>
            </div>
          </div>

          <div>
            <LabeledSelect
              label="业务域"
              value={domain}
              width="100%"
              options={[
                { value: '', label: '未分类' },
                ...domains.map((item) => ({ value: item.code, label: item.name }))
              ]}
              onChange={(value) => setDomain(String(value))}
            />
            <HintText>用于应用中心分组展示，可在应用设置中修改</HintText>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            {(
              [
                {
                  key: 'blank' as CreateSource,
                  title: '空白开始',
                  description: '从一张空表起步，自己设计结构',
                  icon: <FileTextOutlined />
                },
                {
                  key: 'template' as CreateSource,
                  title: '从模板开始',
                  description: '套用常用业务模板，再按需调整',
                  icon: <AppstoreOutlined />
                },
                {
                  key: 'import' as CreateSource,
                  title: '导入元数据',
                  description: '粘贴或上传元数据文件',
                  icon: <UploadOutlined />
                }
              ] as const
            ).map((item) => {
              const active = source === item.key;
              return (
                <Card
                  key={item.key}
                  size="small"
                  hoverable
                  onClick={() => setSource(item.key)}
                  style={{
                    borderColor: active ? tokens.colorPrimary : tokens.colorBorder,
                    boxShadow: active ? `0 0 0 1px ${tokens.colorPrimary}` : undefined,
                    transition: 'border-color 150ms ease-out, box-shadow 150ms ease-out'
                  }}
                  styles={{ body: { padding: 14, position: 'relative' } }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 12,
                      right: 12,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      border: `1px solid ${active ? tokens.colorPrimary : tokens.colorBorder}`,
                      background: active ? tokens.colorPrimary : tokens.colorBgContainer,
                      color: active ? tokens.colorTextInverse : 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11
                    }}
                  >
                    <CheckOutlined />
                  </span>
                  <span
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: tokens.radiusSm,
                      background: active ? tokens.colorPrimaryBg : tokens.colorFillTertiary,
                      border: `1px solid ${active ? tokens.colorPrimaryBg : tokens.colorBorder}`,
                      color: active ? tokens.colorPrimary : tokens.colorTextSecondary,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: 10
                    }}
                  >
                    {item.icon}
                  </span>
                  <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 600, marginBottom: 4 }}>
                    {item.title}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: tokens.colorTextSecondary,
                      lineHeight: 1.5
                    }}
                  >
                    {item.description}
                  </div>
                </Card>
              );
            })}
          </div>

          {source === 'template' ? (
            <div style={{ marginTop: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 10,
                  fontSize: tokens.fontSizeMd,
                  fontWeight: 600
                }}
              >
                选择模板
                <span style={{ fontSize: tokens.fontSizeSm, fontWeight: 400, color: tokens.colorTextSecondary }}>
                  按 metadata-schema-v1 生成
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                {APP_TEMPLATES.map((template) => {
                  const active = templateKey === template.key;
                  const stats = summarizeTemplate(template.tables);
                  return (
                    <Card
                      key={template.key}
                      size="small"
                      hoverable
                      onClick={() => setTemplateKey(template.key)}
                      style={{
                        borderColor: active ? tokens.colorPrimary : tokens.colorBorder,
                        boxShadow: active ? `0 0 0 1px ${tokens.colorPrimary}` : undefined,
                        transition: 'border-color 150ms ease-out, box-shadow 150ms ease-out'
                      }}
                      styles={{ body: { padding: 14 } }}
                    >
                      <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 600, marginBottom: 4 }}>
                        {template.name}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: tokens.colorTextSecondary,
                          lineHeight: 1.5
                        }}
                      >
                        {template.description}
                      </div>
                      <div
                        style={{
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: `1px solid ${tokens.colorBorder}`,
                          fontSize: tokens.fontSizeSm,
                          color: tokens.colorTextSecondary
                        }}
                      >
                        含 {stats.typeCount} 个字段类型
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px', marginTop: 6 }}>
                          {stats.groups.map((group) => (
                            <span
                              key={group.family}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: tokens.fontSizeSm,
                                color: tokens.colorTextSecondary
                              }}
                            >
                              <i
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: familyColor(group.family),
                                  display: 'inline-block',
                                  flexShrink: 0
                                }}
                              />
                              {FAMILY_LABEL[group.family]} {group.typeCount}
                            </span>
                          ))}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          ) : null}

          {source === 'import' ? (
            <div style={{ marginTop: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 10,
                  fontSize: tokens.fontSizeMd,
                  fontWeight: 600
                }}
              >
                导入元数据
                <span style={{ fontSize: tokens.fontSizeSm, fontWeight: 400, color: tokens.colorTextSecondary }}>
                  按 metadata-schema-v1 解析
                </span>
              </div>
              <FieldLabel text="粘贴元数据 JSON" />
              <Input.TextArea
                value={importText}
                spellCheck={false}
                placeholder='{"schema":"metadata-schema-v1","tables":[{"code":"purchase_orders","displayName":"采购单","fields":[{"code":"no","displayName":"单号","logicalType":"text_short"}]}]}'
                onChange={(event) => {
                  setImportText(event.target.value);
                  setImportResult(null);
                }}
                style={{
                  height: 216,
                  fontFamily: MONO,
                  fontSize: tokens.fontSizeMd,
                  lineHeight: 1.6,
                  resize: 'vertical'
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <Button icon={<UploadOutlined />} onClick={() => fileRef.current?.click()}>
                  上传 .json
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void readFile(file);
                    event.target.value = '';
                  }}
                />
                {importFileName ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontFamily: MONO,
                      fontSize: tokens.fontSizeSm,
                      color: tokens.colorTextSecondary,
                      minWidth: 0
                    }}
                  >
                    <FileTextOutlined style={{ color: tokens.colorTextTertiary }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {importFileName}
                    </span>
                  </span>
                ) : null}
                <div style={{ flex: 1 }} />
                <Button type="primary" onClick={runParse}>
                  解析校验
                </Button>
              </div>

              {importResult ? (
                <div
                  style={{
                    marginTop: 14,
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusMd,
                    overflow: 'hidden'
                  }}
                >
                  {importResult.ok ? (
                    <>
                      <ImportRow tone="success">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          解析成功
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.tableCount} 张表</span>
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.fieldCount} 个字段</span>
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.conflictCount} 冲突</span>
                        </span>
                      </ImportRow>
                      {importResult.warnings.map((warning, index) => (
                        <ImportRow key={`${warning}-${index}`} tone="warning">
                          {warning}
                        </ImportRow>
                      ))}
                    </>
                  ) : (
                    <ImportRow tone="error">{importResult.error ?? '解析失败'}</ImportRow>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div>
          <div
            style={{
              border: `1px solid ${tokens.colorBorder}`,
              borderRadius: tokens.radiusMd,
              overflow: 'hidden'
            }}
          >
            {[
              { key: '应用名', value: trimmedName || '未命名应用' },
              {
                key: '应用 code',
                value: (
                  <span style={{ fontFamily: MONO, fontSize: 13 }}>{trimmedCode || '—'}</span>
                )
              },
              {
                key: '图标',
                value: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AppIcon icon={icon} name={trimmedName} size={28} variant="neutral" />
                    {appIconLabel(icon)}
                  </span>
                )
              },
              { key: '数据起点', value: sourceText },
              { key: '将生成', value: generatedText }
            ].map((row, index, list) => (
              <div
                key={row.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 16px',
                  borderBottom: index === list.length - 1 ? undefined : `1px solid ${tokens.colorBorder}`
                }}
              >
                <span
                  style={{
                    width: 88,
                    flexShrink: 0,
                    fontSize: 13,
                    color: tokens.colorTextSecondary
                  }}
                >
                  {row.key}
                </span>
                <span
                  style={{
                    fontSize: tokens.fontSizeMd,
                    color: tokens.colorTextPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
          <Typography.Paragraph type="secondary" style={{ marginTop: 14, marginBottom: 0 }}>
            创建后进入应用工作台，可继续调整表结构；发布前会执行校验。
          </Typography.Paragraph>
        </div>
      ) : null}
    </Modal>
  );
}
