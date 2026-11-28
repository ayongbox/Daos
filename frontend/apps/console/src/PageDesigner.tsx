import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Divider,
  Form,
  Input,
  Select,
  Space,
  Switch,
  Tag,
  Typography
} from 'antd';
import {
  CanvasItemShell,
  PanelField,
  PanelInput,
  PanelNumber,
  PanelSelect,
  newId,
  now,
  uniqueCode
} from '@daos/designer';
import { AppIcon, EmptyState, IconPicker, ModalForm, requiredRule, tokens } from '@daos/ui';
import type { SchemaApp, SchemaForm, SchemaMenu, SchemaTable, SchemaView } from '@daos/metadata';
import {
  PAGE_BLOCK_LABELS,
  readBlocks,
  writeBlocks,
  type PageBlock,
  type PageBlockType
} from './pageLayout';
import { scaffoldTablePage } from './pageScaffold';

interface AppPage {
  menu: SchemaMenu;
  view: SchemaView | null;
  form: SchemaForm | null;
  table: SchemaTable | null;
}

/** 左侧列表分节：分组节带 GROUP 菜单，「未分组」节 group 为 null；分组节可含二级子分组节。 */
interface PageSection {
  key: string;
  group: SchemaMenu | null;
  pages: AppPage[];
  subSections: PageSection[];
}

/** 「未分组」哨兵值：分组下拉的未分组选项与左侧未分组节共用。 */
const UNGROUPED_KEY = '__ungrouped__';

/** 叶子菜单归属分组：ext.groupId 为空或非字符串时视为未分组。 */
function menuGroupId(menu: SchemaMenu): string | null {
  const raw = menu.ext?.groupId;
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** 页面 = 菜单 + 目标视图 + 绑定表单，不新增元数据对象。 */
function toPage(app: SchemaApp, menu: SchemaMenu): AppPage {
  const view =
    menu.menuType === 'VIEW'
      ? (app.views ?? []).find((item) => !item.deleted && item.id === menu.targetId) ?? null
      : null;
  const targetForm =
    menu.menuType === 'FORM'
      ? app.forms.find((item) => !item.deleted && item.id === menu.targetId) ?? null
      : null;
  const tableId =
    view?.tableId ??
    targetForm?.tableId ??
    (menu.menuType === 'TABLE' ? menu.targetId : null);
  const table = tableId ? app.tables.find((item) => item.id === tableId) ?? null : null;
  const boundFormId = typeof menu.ext?.formId === 'string' ? menu.ext.formId : null;
  const boundForm = boundFormId
    ? app.forms.find((item) => !item.deleted && item.id === boundFormId) ?? null
    : null;
  const form =
    targetForm ??
    boundForm ??
    (table ? app.forms.find((item) => !item.deleted && item.tableId === table.id) ?? null : null);
  return { menu, view, form, table };
}

/** 左侧页面项：图标 + 名称 + 数据表 + 隐藏标记，选中高亮。 */
function PageListItem({
  page,
  active,
  onSelect
}: {
  page: AppPage;
  active: boolean;
  onSelect: (menuId: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(page.menu.id)}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 10px',
        borderRadius: tokens.radiusMd,
        border: 'none',
        cursor: 'pointer',
        textAlign: 'left',
        background: active ? tokens.colorPrimaryBg : 'transparent'
      }}
    >
      <AppIcon icon={page.menu.icon} name={page.menu.displayName} size={30} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <Typography.Text strong ellipsis style={{ display: 'block' }}>
          {page.menu.displayName}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
          {page.table?.displayName ?? '未知数据表'}
        </Typography.Text>
      </div>
      {page.menu.visible ? null : <Tag>隐藏</Tag>}
    </button>
  );
}

export function PageDesigner({
  app,
  onChange,
  initialMenuId
}: {
  app: SchemaApp;
  onChange: (app: SchemaApp) => void;
  initialMenuId?: string | null;
  }) {
  const { message, modal } = AntApp.useApp();
  const [selectedMenuId, setSelectedMenuId] = useState<string | null>(initialMenuId ?? null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm<{ tableId: string; groupId?: string }>();
  const [groupCreateOpen, setGroupCreateOpen] = useState(false);
  const [groupCreateForm] = Form.useForm<{ name: string; parentId?: string }>();
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);

  // 深链：从工作台/健康检查定位到指定页面
  useEffect(() => {
    if (!initialMenuId) return;
    const target = (app.menus ?? []).find(
      (menu) => menu.id === initialMenuId && !menu.deleted && menu.menuType !== 'TABLE'
    );
    if (target) {
      setSelectedMenuId(target.id);
      setSelectedBlockId(null);
    }
  }, [initialMenuId, app.menus]);

  const groups = useMemo(
    () =>
      (app.menus ?? [])
        .filter((menu) => !menu.deleted && menu.menuType === 'GROUP')
        .sort((left, right) => left.sortOrder - right.sortOrder),
    [app]
  );

  const pages = useMemo(
    () =>
      (app.menus ?? [])
        .filter((menu) => !menu.deleted && menu.menuType !== 'TABLE' && menu.menuType !== 'GROUP')
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((menu) => toPage(app, menu)),
    [app]
  );

  const selected = pages.find((page) => page.menu.id === selectedMenuId) ?? null;
  const selectedGroup = groups.find((group) => group.id === selectedMenuId) ?? null;

  /** 页面归属分组：ext.groupId 指向已删除/不存在的分组时回落未分组。 */
  function groupIdOf(page: AppPage): string | null {
    const groupId = menuGroupId(page.menu);
    return groupId && groups.some((group) => group.id === groupId) ? groupId : null;
  }

  /** 分组的父级分组：ext.groupId 指向自身或失效分组时视为顶级。 */
  function parentOfGroup(group: SchemaMenu): SchemaMenu | null {
    const parentId = menuGroupId(group);
    if (!parentId || parentId === group.id) return null;
    return groups.find((item) => item.id === parentId) ?? null;
  }

  // 两级分组：顶级分组 → 子分组 → 页面。超出两级的脏数据子分组提升为顶级。
  const topLevelGroups: SchemaMenu[] = [];
  const subGroupsOf = new Map<string, SchemaMenu[]>();
  for (const group of groups) {
    const parent = parentOfGroup(group);
    if (parent && parentOfGroup(parent) === null) {
      subGroupsOf.set(parent.id, [...(subGroupsOf.get(parent.id) ?? []), group]);
    } else {
      topLevelGroups.push(group);
    }
  }

  // 分组节按 sortOrder 升序排前面，「未分组」节排最后
  const sections: PageSection[] = topLevelGroups.map((group) => ({
    key: group.id,
    group,
    pages: pages.filter((page) => groupIdOf(page) === group.id),
    subSections: (subGroupsOf.get(group.id) ?? []).map((sub) => ({
      key: sub.id,
      group: sub,
      pages: pages.filter((page) => groupIdOf(page) === sub.id),
      subSections: []
    }))
  }));
  const ungroupedPages = pages.filter((page) => groupIdOf(page) === null);
  if (ungroupedPages.length > 0) {
    sections.push({ key: UNGROUPED_KEY, group: null, pages: ungroupedPages, subSections: [] });
  }

  // 「所属分组」下拉选项：顶级分组 → 子分组（带父级前缀），未分组置顶。
  const groupSelectOptions = [
    { value: UNGROUPED_KEY, label: '未分组' },
    ...topLevelGroups.flatMap((group) => [
      { value: group.id, label: group.displayName },
      ...(subGroupsOf.get(group.id) ?? []).map((sub) => ({
        value: sub.id,
        label: `${group.displayName} / ${sub.displayName}`
      }))
    ])
  ];
  const blocks = selected
    ? readBlocks(selected.menu, {
        viewId: selected.view?.id,
        formId: selected.form?.id
      })
    : [];
  const activeBlock = blocks.find((block) => block.id === selectedBlockId) ?? null;

  function applyBlocks(next: PageBlock[]) {
    if (!selected) return;
    patchMenu(selected.menu.id, (menu) => writeBlocks(menu, next));
  }

  function addBlock(type: PageBlockType) {
    if (!selected) return;
    const block: PageBlock = {
      id: crypto.randomUUID(),
      type,
      title: PAGE_BLOCK_LABELS[type]
    };
    if (type === 'list' || type === 'metrics') block.viewId = selected.view?.id;
    if (type === 'form') block.formId = selected.form?.id;
    if (type === 'text') block.text = '';
    applyBlocks([...blocks, block]);
    setSelectedBlockId(block.id);
  }

  function patchBlock(blockId: string, update: Partial<PageBlock>) {
    applyBlocks(blocks.map((block) => (block.id === blockId ? { ...block, ...update } : block)));
  }

  function moveBlock(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    applyBlocks(next);
  }

  function removeBlock(blockId: string) {
    applyBlocks(blocks.filter((block) => block.id !== blockId));
    setSelectedBlockId((current) => (current === blockId ? null : current));
  }

  function patchMenu(menuId: string, update: (menu: SchemaMenu) => SchemaMenu) {
    onChange({
      ...app,
      menus: (app.menus ?? []).map((menu) => (menu.id === menuId ? update(menu) : menu))
    });
  }

  function createPage(values: { tableId: string; groupId?: string }) {
    const table = app.tables.find((item) => item.id === values.tableId);
    if (!table) return;
    const { app: scaffolded, created } = scaffoldTablePage(app, table);
    const view = (scaffolded.views ?? []).find((item) => !item.deleted && item.tableId === table.id);
    const menu = (scaffolded.menus ?? []).find(
      (item) => !item.deleted && item.menuType === 'VIEW' && item.targetId === view?.id
    );
    if (!menu) {
      message.warning('该表还没有字段，请先在数据建模中添加字段');
      return;
    }
    // 明确选择了分组时把页面归属到该分组；未分组保持不动
    const pickedGroup =
      values.groupId && values.groupId !== UNGROUPED_KEY
        ? (scaffolded.menus ?? []).find(
            (item) => !item.deleted && item.menuType === 'GROUP' && item.id === values.groupId
          ) ?? null
        : null;
    const next =
      pickedGroup && menuGroupId(menu) !== pickedGroup.id
        ? {
            ...scaffolded,
            menus: (scaffolded.menus ?? []).map((item) =>
              item.id === menu.id ? { ...item, ext: { ...item.ext, groupId: pickedGroup.id } } : item
            )
          }
        : scaffolded;
    if (created.length > 0 || next !== scaffolded) {
      onChange(next);
    }
    if (created.length > 0) {
      message.success(`已生成${created.join('、')}`);
    } else {
      message.info('该表已有页面，已为你打开');
    }
    setSelectedMenuId(menu.id);
    setCreateOpen(false);
    createForm.resetFields();
  }

  function deletePage(menu: SchemaMenu) {
    modal.confirm({
      title: `删除页面「${menu.displayName}」？`,
      content: '只删除页面菜单，关联的表单与视图会保留',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        onChange({
          ...app,
          menus: (app.menus ?? []).filter((item) => item.id !== menu.id)
        });
        setSelectedMenuId((current) => (current === menu.id ? null : current));
      }
    });
  }

  function toggleSection(key: string) {
    setCollapsedIds((current) =>
      current.includes(key) ? current.filter((id) => id !== key) : [...current, key]
    );
  }

  /** 新建分组：创建 menuType='GROUP' 的菜单节点（无导航目标），可挂在顶级分组下作子分组，并选中进入配置。 */
  function createGroup(values: { name: string; parentId?: string }) {
    const timestamp = now();
    const parent =
      values.parentId && values.parentId !== UNGROUPED_KEY
        ? topLevelGroups.find((group) => group.id === values.parentId)
        : null;
    const group: SchemaMenu = {
      id: newId(),
      appId: app.id,
      code: uniqueCode(
        `group_${(app.menus ?? []).length + 1}`,
        (app.menus ?? []).map((menu) => menu.code)
      ),
      displayName: values.name,
      icon: null,
      menuType: 'GROUP',
      targetId: '',
      sortOrder: (app.menus ?? []).length,
      visible: true,
      status: 'DRAFT',
      ext: parent ? { groupId: parent.id } : {},
      createdBy: 'console',
      createdAt: timestamp,
      updatedBy: 'console',
      updatedAt: timestamp,
      deleted: false,
      schemaVersion: 1
    };
    onChange({ ...app, menus: [...(app.menus ?? []), group] });
    setSelectedMenuId(group.id);
    setSelectedBlockId(null);
    setGroupCreateOpen(false);
    groupCreateForm.resetFields();
  }

  /** 删除分组：软删除 GROUP 节点；其下页面移回「未分组」，子分组提升为顶级（清掉 ext.groupId）。 */
  function deleteGroup(group: SchemaMenu) {
    modal.confirm({
      title: `删除分组「${group.displayName}」？`,
      content: '分组下的页面会移回「未分组」，子分组会提升为顶级分组，页面本身不会被删除',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        onChange({
          ...app,
          menus: (app.menus ?? []).map((menu) => {
            if (menu.id === group.id) return { ...menu, deleted: true };
            if (menuGroupId(menu) === group.id) {
              const nextExt: Record<string, unknown> = { ...menu.ext };
              delete nextExt.groupId;
              return { ...menu, ext: nextExt };
            }
            return menu;
          })
        });
        setSelectedMenuId((current) => (current === group.id ? null : current));
      }
    });
  }

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
      <Card
        size="small"
        title="页面"
        extra={
          <Space size={4}>
            <Button size="small" onClick={() => setGroupCreateOpen(true)}>
              新建分组
            </Button>
            <Button size="small" type="primary" onClick={() => setCreateOpen(true)}>
              新建页面
            </Button>
          </Space>
        }
        style={{ width: 280, flex: '0 0 280px' }}
        styles={{ body: { padding: pages.length === 0 && groups.length === 0 ? 24 : 8 } }}
      >
        {pages.length === 0 && groups.length === 0 ? (
          <EmptyState compact title="还没有页面" description="从数据表生成一个。" />
        ) : groups.length === 0 ? (
          // 一个分组都没有时保持现状平铺
          <Space direction="vertical" style={{ width: '100%' }} size={4}>
            {pages.map((page) => (
              <PageListItem
                key={page.menu.id}
                page={page}
                active={page.menu.id === selectedMenuId}
                onSelect={setSelectedMenuId}
              />
            ))}
          </Space>
        ) : (
          // 按分组分节：分组节在前（sortOrder 升序），「未分组」节排最后
          <Space direction="vertical" style={{ width: '100%' }} size={8}>
            {sections.map((section) => {
              const collapsed = collapsedIds.includes(section.key);
              const active = section.group !== null && section.group.id === selectedMenuId;
              const pageCount =
                section.pages.length +
                section.subSections.reduce((sum, sub) => sum + sub.pages.length, 0);
              return (
                <div key={section.key}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 6px',
                      borderRadius: tokens.radiusMd,
                      background: active ? tokens.colorPrimaryBg : tokens.colorFillTertiary
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection(section.key)}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: 0,
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      {section.group ? (
                        <AppIcon
                          icon={section.group.icon}
                          name={section.group.displayName}
                          size={22}
                        />
                      ) : null}
                      <Typography.Text strong ellipsis style={{ flex: 1, minWidth: 0 }}>
                        {section.group ? section.group.displayName : '未分组'}
                      </Typography.Text>
                      <Tag style={{ marginInlineEnd: 0 }}>{pageCount}</Tag>
                      <Typography.Text type="secondary">{collapsed ? '▸' : '▾'}</Typography.Text>
                    </button>
                    {section.group ? (
                      <Button
                        size="small"
                        type="text"
                        onClick={() => {
                          if (!section.group) return;
                          setSelectedMenuId(section.group.id);
                          setSelectedBlockId(null);
                        }}
                      >
                        配置
                      </Button>
                    ) : null}
                  </div>
                  {collapsed ? null : section.pages.length === 0 && section.subSections.length === 0 ? (
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: 12, padding: '4px 10px', display: 'block' }}
                    >
                      暂无页面
                    </Typography.Text>
                  ) : (
                    <Space direction="vertical" style={{ width: '100%', marginTop: 4 }} size={4}>
                      {section.pages.map((page) => (
                        <PageListItem
                          key={page.menu.id}
                          page={page}
                          active={page.menu.id === selectedMenuId}
                          onSelect={setSelectedMenuId}
                        />
                      ))}
                      {section.subSections.map((sub) => {
                        const subCollapsed = collapsedIds.includes(sub.key);
                        const subActive = sub.group !== null && sub.group.id === selectedMenuId;
                        return (
                          <div key={sub.key} style={{ paddingLeft: 10 }}>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '4px 6px',
                                borderRadius: tokens.radiusMd,
                                background: subActive ? tokens.colorPrimaryBg : 'transparent'
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => toggleSection(sub.key)}
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  padding: 0,
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  textAlign: 'left'
                                }}
                              >
                                {sub.group ? (
                                  <AppIcon
                                    icon={sub.group.icon}
                                    name={sub.group.displayName}
                                    size={20}
                                  />
                                ) : null}
                                <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>
                                  {sub.group ? sub.group.displayName : '子分组'}
                                </Typography.Text>
                                <Tag style={{ marginInlineEnd: 0 }}>{sub.pages.length}</Tag>
                                <Typography.Text type="secondary">
                                  {subCollapsed ? '▸' : '▾'}
                                </Typography.Text>
                              </button>
                              {sub.group ? (
                                <Button
                                  size="small"
                                  type="text"
                                  onClick={() => {
                                    if (!sub.group) return;
                                    setSelectedMenuId(sub.group.id);
                                    setSelectedBlockId(null);
                                  }}
                                >
                                  配置
                                </Button>
                              ) : null}
                            </div>
                            {subCollapsed ? null : sub.pages.length === 0 ? (
                              <Typography.Text
                                type="secondary"
                                style={{ fontSize: 12, padding: '4px 10px', display: 'block' }}
                              >
                                暂无页面
                              </Typography.Text>
                            ) : (
                              <Space
                                direction="vertical"
                                style={{ width: '100%', marginTop: 4 }}
                                size={4}
                              >
                                {sub.pages.map((page) => (
                                  <PageListItem
                                    key={page.menu.id}
                                    page={page}
                                    active={page.menu.id === selectedMenuId}
                                    onSelect={setSelectedMenuId}
                                  />
                                ))}
                              </Space>
                            )}
                          </div>
                        );
                      })}
                    </Space>
                  )}
                </div>
              );
            })}
          </Space>
        )}
      </Card>

      <div style={{ flex: 1, minWidth: 0 }}>
        {selectedGroup ? (
          <Card
            size="small"
            title={
              <Space>
                <span>{selectedGroup.displayName}</span>
                <Tag>{selectedGroup.code}</Tag>
              </Space>
            }
            extra={
              <Button size="small" danger onClick={() => deleteGroup(selectedGroup)}>
                删除分组
              </Button>
            }
          >
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <PanelInput
                label="分组名称"
                layout="inline"
                value={selectedGroup.displayName}
                onChange={(displayName) =>
                  patchMenu(selectedGroup.id, (menu) => ({ ...menu, displayName }))
                }
              />

              <PanelSelect
                label="上级分组"
                layout="inline"
                value={menuGroupId(selectedGroup) ?? UNGROUPED_KEY}
                options={[
                  { value: UNGROUPED_KEY, label: '顶级分组' },
                  ...topLevelGroups
                    .filter((group) => group.id !== selectedGroup.id)
                    .map((group) => ({ value: group.id, label: group.displayName }))
                ]}
                onChange={(value) => {
                  const parentId = value === UNGROUPED_KEY ? null : value;
                  onChange({
                    ...app,
                    menus: (app.menus ?? []).map((menu) => {
                      if (menu.id === selectedGroup.id) {
                        const nextExt: Record<string, unknown> = { ...menu.ext };
                        if (parentId) nextExt.groupId = parentId;
                        else delete nextExt.groupId;
                        return { ...menu, ext: nextExt };
                      }
                      // 本分组的子分组提升为顶级，避免出现三级嵌套
                      if (menu.menuType === 'GROUP' && menuGroupId(menu) === selectedGroup.id) {
                        const nextExt: Record<string, unknown> = { ...menu.ext };
                        delete nextExt.groupId;
                        return { ...menu, ext: nextExt };
                      }
                      return menu;
                    })
                  });
                }}
              />

              <PanelField label="分组图标" layout="inline">
                <IconPicker
                  value={selectedGroup.icon ?? undefined}
                  onChange={(icon) =>
                    patchMenu(selectedGroup.id, (menu) => ({ ...menu, icon }))
                  }
                />
              </PanelField>

              <PanelNumber
                label="排序"
                layout="inline"
                min={0}
                value={selectedGroup.sortOrder}
                onChange={(value) =>
                  patchMenu(selectedGroup.id, (menu) => ({
                    ...menu,
                    sortOrder: value ?? menu.sortOrder
                  }))
                }
              />

              <PanelField label="运行端可见" layout="inline">
                <Switch
                  checked={selectedGroup.visible}
                  onChange={(visible) =>
                    patchMenu(selectedGroup.id, (menu) => ({ ...menu, visible }))
                  }
                />
              </PanelField>

              <Alert
                type="info"
                showIcon
                message="分组说明"
                description="分组用于运行端侧栏的折叠归类；在页面配置里把「所属分组」指向本分组（或其子分组）即可归入。分组只支持嵌套一层子分组。"
              />
            </Space>
          </Card>
        ) : !selected ? (
          <Card size="small">
            <EmptyState title="选择左侧页面进行配置，或新建页面" />
          </Card>
        ) : (
          <Card
            size="small"
            title={
              <Space>
                <span>{selected.menu.displayName}</span>
                <Tag>{selected.menu.code}</Tag>
              </Space>
            }
            extra={
              <Button size="small" danger onClick={() => deletePage(selected.menu)}>
                删除页面
              </Button>
            }
          >
            <Space direction="vertical" style={{ width: '100%' }} size={14}>
              {!selected.view || !selected.form ? (
                <Alert
                  type="warning"
                  showIcon
                  message="页面目标不完整"
                  description="请先选择该数据表下的视图与表单；没有可用选项时回数据表点击「生成页面」。"
                />
              ) : null}

              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                <PanelInput
                  label="页面名称"
                  layout="inline"
                  value={selected.menu.displayName}
                  onChange={(displayName) =>
                    patchMenu(selected.menu.id, (menu) => ({
                      ...menu,
                      displayName
                    }))
                  }
                />

                <PanelField label="页面图标" layout="inline">
                  <IconPicker
                    value={selected.menu.icon ?? undefined}
                    onChange={(icon) =>
                      patchMenu(selected.menu.id, (menu) => ({ ...menu, icon }))
                    }
                  />
                </PanelField>

                <PanelSelect
                  label="所属分组"
                  layout="inline"
                  value={groupIdOf(selected) ?? UNGROUPED_KEY}
                  options={groupSelectOptions}
                  onChange={(groupId) =>
                    patchMenu(selected.menu.id, (menu) => {
                      if (groupId === UNGROUPED_KEY) {
                        // 选「未分组」时删除 ext 里的 groupId 键
                        const nextExt: Record<string, unknown> = { ...menu.ext };
                        delete nextExt.groupId;
                        return { ...menu, ext: nextExt };
                      }
                      return { ...menu, ext: { ...menu.ext, groupId } };
                    })
                  }
                />

                <PanelField label="数据表" layout="inline">
                  <Space>
                    <Tag>{selected.table?.code ?? '-'}</Tag>
                    <Typography.Text>{selected.table?.displayName ?? '未绑定'}</Typography.Text>
                  </Space>
                </PanelField>

                <PanelSelect
                  label="绑定视图"
                  layout="inline"
                  value={selected.view?.id ?? null}
                  placeholder="选择视图"
                  options={(app.views ?? [])
                    .filter(
                      (view) => !view.deleted && view.tableId === selected.table?.id
                    )
                    .map((view) => ({ value: view.id, label: view.displayName }))}
                  onChange={(viewId) =>
                    patchMenu(selected.menu.id, (menu) => ({
                      ...menu,
                      menuType: 'VIEW',
                      targetId: viewId
                    }))
                  }
                />

                <PanelSelect
                  label="绑定表单"
                  layout="inline"
                  value={selected.form?.id ?? null}
                  placeholder="选择表单"
                  options={app.forms
                    .filter(
                      (form) => !form.deleted && form.tableId === selected.table?.id
                    )
                    .map((form) => ({ value: form.id, label: form.displayName }))}
                  onChange={(formId) =>
                    patchMenu(selected.menu.id, (menu) => ({
                      ...menu,
                      ext: { ...menu.ext, formId }
                    }))
                  }
                />

                <PanelNumber
                  label="排序"
                  layout="inline"
                  min={0}
                  value={selected.menu.sortOrder}
                  onChange={(value) =>
                    patchMenu(selected.menu.id, (menu) => ({
                      ...menu,
                      sortOrder: value ?? menu.sortOrder
                    }))
                  }
                />

                <PanelField label="运行端可见" layout="inline">
                  <Switch
                    checked={selected.menu.visible}
                    onChange={(visible) =>
                      patchMenu(selected.menu.id, (menu) => ({ ...menu, visible }))
                    }
                  />
                </PanelField>
              </Space>

              <Divider style={{ margin: '4px 0' }} />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8
                }}
              >
                <div>
                  <Typography.Text strong>页面布局</Typography.Text>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 12, marginInlineStart: 8 }}
                  >
                    按顺序组合说明、指标卡、列表与表单
                  </Typography.Text>
                </div>
                <Space size={4} wrap>
                  <Button size="small" onClick={() => addBlock('text')}>
                    ＋ 说明
                  </Button>
                  <Button size="small" onClick={() => addBlock('metrics')}>
                    ＋ 指标卡
                  </Button>
                  <Button size="small" onClick={() => addBlock('list')}>
                    ＋ 数据列表
                  </Button>
                  <Button size="small" onClick={() => addBlock('form')}>
                    ＋ 表单
                  </Button>
                </Space>
              </div>

              {blocks.length === 0 ? (
                <EmptyState compact title="还没有布局" description="添加组件组成页面。" />
              ) : (
                <Space direction="vertical" style={{ width: '100%' }} size={8}>
                  {blocks.map((block, index) => {
                    const active = block.id === selectedBlockId;
                    return (
                      <CanvasItemShell
                        key={block.id}
                        active={active}
                        padding="8px 10px"
                        radius={tokens.radiusMd}
                        onClick={() => setSelectedBlockId(block.id)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
                          <Tag style={{ marginInlineEnd: 0 }}>
                            {PAGE_BLOCK_LABELS[block.type]}
                          </Tag>
                          <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>
                            {block.title || '未命名'}
                          </Typography.Text>
                          <Button
                            size="small"
                            type="text"
                            disabled={index === 0}
                            onClick={(event) => {
                              event.stopPropagation();
                              moveBlock(index, -1);
                            }}
                          >
                            ↑
                          </Button>
                          <Button
                            size="small"
                            type="text"
                            disabled={index === blocks.length - 1}
                            onClick={(event) => {
                              event.stopPropagation();
                              moveBlock(index, 1);
                            }}
                          >
                            ↓
                          </Button>
                          <Button
                            size="small"
                            type="text"
                            danger
                            onClick={(event) => {
                              event.stopPropagation();
                              removeBlock(block.id);
                            }}
                          >
                            删除
                          </Button>
                        </div>

                        {active ? (
                          <Space
                            direction="vertical"
                            size={8}
                            style={{ width: '100%', marginTop: 10 }}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <PanelInput
                              label="标题"
                              layout="inline"
                              labelWidth={72}
                              size="small"
                              value={block.title}
                              placeholder="组件的显示标题"
                              onChange={(title) =>
                                patchBlock(block.id, { title })
                              }
                            />

                            {block.type === 'text' ? (
                              <PanelInput
                                label="内容"
                                layout="inline"
                                labelWidth={72}
                                rows={3}
                                value={block.text}
                                placeholder="页面说明、操作指引等"
                                onChange={(text) =>
                                  patchBlock(block.id, { text })
                                }
                              />
                            ) : block.type === 'form' ? (
                              <PanelSelect
                                label="表单"
                                layout="inline"
                                labelWidth={72}
                                size="small"
                                value={block.formId}
                                placeholder="选择表单"
                                options={app.forms
                                  .filter((form) => !form.deleted)
                                  .map((form) => ({
                                    value: form.id,
                                    label: `${form.displayName} · ${form.code}`
                                  }))}
                                onChange={(formId) => patchBlock(block.id, { formId })}
                              />
                            ) : (
                              <PanelSelect
                                label="视图"
                                layout="inline"
                                labelWidth={72}
                                size="small"
                                value={block.viewId}
                                placeholder="选择视图"
                                options={(app.views ?? [])
                                  .filter((view) => !view.deleted)
                                  .map((view) => ({
                                    value: view.id,
                                    label: `${view.displayName} · ${view.code}`
                                  }))}
                                onChange={(viewId) => patchBlock(block.id, { viewId })}
                              />
                            )}
                          </Space>
                        ) : null}
                      </CanvasItemShell>
                    );
                  })}
                </Space>
              )}

              <Alert
                type="info"
                showIcon
                message="权限说明"
                description="运行端入口需要 app:view 权限且页面处于可见状态；记录的新增、编辑、删除由 table:read / create / update / delete 权限控制。"
              />
            </Space>
          </Card>
        )}
      </div>

      <ModalForm
        title="新建页面"
        open={createOpen}
        okText="生成页面"
        form={createForm}
        initialValues={{ groupId: UNGROUPED_KEY }}
        onSubmit={createPage}
        onCancel={() => setCreateOpen(false)}
      >
          <Form.Item
            name="tableId"
            label="数据表"
            rules={[requiredRule('请选择数据表')]}
            extra="系统会补齐该表的默认表单、默认列表和默认菜单"
          >
            <Select
              placeholder="选择数据表"
              options={app.tables
                .filter((table) => !table.deleted)
                .map((table) => ({
                  value: table.id,
                  label: `${table.displayName}（${table.code}）`
                }))}
            />
          </Form.Item>
          <Form.Item name="groupId">
            <PanelSelect label="所属分组" options={groupSelectOptions} />
          </Form.Item>
      </ModalForm>

      <ModalForm
        title="新建分组"
        open={groupCreateOpen}
        okText="创建"
        form={groupCreateForm}
        onSubmit={createGroup}
        onCancel={() => setGroupCreateOpen(false)}
        initialValues={{ parentId: UNGROUPED_KEY }}
      >
          <Form.Item name="name" label="分组名称" rules={[requiredRule('请输入分组名称')]}>
            <Input placeholder="如：订单管理" maxLength={32} />
          </Form.Item>
          <Form.Item name="parentId">
            <PanelSelect
              label="上级分组"
              options={[
                { value: UNGROUPED_KEY, label: '顶级分组' },
                ...topLevelGroups.map((group) => ({ value: group.id, label: group.displayName }))
              ]}
            />
          </Form.Item>
      </ModalForm>
    </div>
  );
}
