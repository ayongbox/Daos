import type {
  FieldConfig,
  FieldLogicalType,
  SchemaField,
  SchemaTable
} from '@daos/metadata';

/** 生成 26 位 Crockford Base32 标识，与后端 ULID 风格一致。 */
export function newId(): string {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let time = Date.now();
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out = alphabet.charAt(time % 32) + out;
    time = Math.floor(time / 32);
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) {
    out += alphabet.charAt(byte % 32);
  }
  return out;
}

export function now(): string {
  return new Date().toISOString();
}

export function newTable(appId: string, code: string, displayName: string, sortOrder: number): SchemaTable {
  const timestamp = now();
  return {
    id: newId(),
    appId,
    ownership: 'APPLICATION',
    shareable: false,
    storageMode: 'PHYSICAL',
    promotedColumns: [],
    externalRef: null,
    code,
    displayName,
    description: null,
    icon: null,
    color: null,
    groupCode: null,
    sortOrder,
    kind: 'MAIN',
    status: 'DRAFT',
    system: false,
    nameFieldId: null,
    subtitleFieldIds: [],
    defaultSortFieldId: null,
    defaultSortDirection: 'ASC',
    options: {
      softDelete: true,
      auditEnabled: true,
      tenantScoped: true,
      allowImport: true,
      allowExport: true,
      allowBulkEdit: true,
      allowQuickCreate: true,
      allowAttachment: true,
      recordTitleExpression: null,
      defaultPageSize: 20,
      duplicateCheckFieldIds: [],
      ownerFieldId: null,
      deptFieldId: null,
      enableComments: false,
      enableAttachmentsPanel: true,
      enableChangeHistory: true,
      colorRuleEnabled: false
    },
    fields: [],
    indexes: [],
    relations: [],
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

export function newField(
  appId: string,
  table: SchemaTable,
  code: string,
  displayName: string,
  logicalType: FieldLogicalType,
  config: FieldConfig
): SchemaField {
  const timestamp = now();
  return {
    id: newId(),
    appId,
    tableId: table.id,
    code,
    displayName,
    description: null,
    logicalType,
    config,
    constraints: {
      required: false,
      unique: false,
      indexed: false,
      searchable: true,
      sortable: true,
      filterable: true,
      immutable: false,
      caseSensitive: false,
      trimWhitespace: true,
      defaultValue: null,
      defaultValueExpression: null,
      deprecated: false,
      deprecatedAt: null
    },
    ui: {
      placeholder: null,
      helpText: null,
      tooltip: null,
      prefix: null,
      suffix: null,
      width: null,
      align: 'left',
      hiddenInList: false,
      hiddenInDetail: false,
      readonlyInForm: false
    },
    status: 'DRAFT',
    system: false,
    nameField: table.fields.length === 0,
    sortOrder: table.fields.length,
    groupCode: null,
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}
