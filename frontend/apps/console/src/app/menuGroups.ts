import type { SchemaApp } from '@daos/metadata';
import type { MenuSummary } from '../api';
import { readBlocks } from '../page/pageLayout';
import { DEFAULT_GROUP_ID } from '../routing/routes';

/** 把草稿菜单解析成运行菜单结构（含 GROUP 分组节点），用于设计预览。 */
export function draftMenuList(draft: SchemaApp): MenuSummary[] {
  return (draft.menus ?? [])
    .filter((menu) => !menu.deleted && menu.visible)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((menu) => {
      if (menu.menuType === 'GROUP') {
        return {
          menuId: menu.id,
          menuCode: menu.code,
          displayName: menu.displayName,
          icon: menu.icon,
          menuType: 'GROUP',
          targetId: '',
          targetCode: null,
          formCode: null,
          layout: null,
          groupId:
            typeof menu.ext?.groupId === 'string' && menu.ext.groupId ? menu.ext.groupId : null
        };
      }
      const view =
        menu.menuType === 'VIEW'
          ? (draft.views ?? []).find((item) => !item.deleted && item.id === menu.targetId)
          : undefined;
      const targetForm =
        menu.menuType === 'FORM'
          ? draft.forms.find((item) => !item.deleted && item.id === menu.targetId)
          : undefined;
      const boundFormId = typeof menu.ext?.formId === 'string' ? menu.ext.formId : null;
      const boundForm = boundFormId
        ? draft.forms.find((item) => !item.deleted && item.id === boundFormId)
        : undefined;
      const tableId =
        view?.tableId ??
        targetForm?.tableId ??
        (menu.menuType === 'TABLE' ? menu.targetId : null);
      const fallbackForm = tableId
        ? draft.forms.find((item) => !item.deleted && item.tableId === tableId)
        : undefined;
      return {
        menuId: menu.id,
        menuCode: menu.code,
        displayName: menu.displayName,
        icon: menu.icon,
        menuType: menu.menuType,
        targetId: menu.targetId,
        targetCode: view?.code ?? targetForm?.code ?? null,
        formCode: (targetForm ?? boundForm ?? fallbackForm)?.code ?? null,
        groupId:
          typeof menu.ext?.groupId === 'string' && menu.ext.groupId ? menu.ext.groupId : null,
        layout: {
          blocks: readBlocks(menu, {
            viewId: view?.id,
            formId: (targetForm ?? boundForm ?? fallbackForm)?.id
          })
        }
      };
    });
}

/** 运行导航的分组节点：GROUP 菜单为真实分组，synthetic 为「未分组」合成分组。 */
export interface MenuGroupNode {
  groupId: string;
  displayName: string;
  icon?: string | null;
  synthetic: boolean;
  items: MenuSummary[];
  /** 二级子分组（分组只允许嵌套一层）。 */
  subGroups: MenuGroupNode[];
}

/**
 * 把菜单列表按两级分组归组（顶级分组 → 子分组 → 叶子），保持传入顺序：
 * 叶子与子分组都经 ext.groupId 归属父级；无归属或归属已失效的叶子进「未分组」合成分组；
 * 超出两级的脏数据子分组提升为顶级分组，保证每个节点只渲染一次。
 */
export function buildMenuGroups(menus: MenuSummary[]): MenuGroupNode[] {
  const groups = menus.filter((menu) => menu.menuType === 'GROUP');
  const leaves = menus.filter((menu) => menu.menuType !== 'GROUP');
  const byId = new Map(groups.map((group) => [group.menuId, group]));
  const parentOf = (group: MenuSummary): MenuSummary | null => {
    if (!group.groupId || group.groupId === group.menuId) return null;
    return byId.get(group.groupId) ?? null;
  };
  const topLevel: MenuSummary[] = [];
  const subGroupsOf = new Map<string, MenuSummary[]>();
  for (const group of groups) {
    const parent = parentOf(group);
    // 只有父级是顶级分组时才作子分组（两级），其余（含循环引用脏数据）提升为顶级。
    if (parent && parentOf(parent) === null) {
      subGroupsOf.set(parent.menuId, [...(subGroupsOf.get(parent.menuId) ?? []), group]);
    } else {
      topLevel.push(group);
    }
  }
  const itemsOf = (groupId: string) => leaves.filter((menu) => menu.groupId === groupId);
  const nodeOf = (group: MenuSummary, subGroups: MenuGroupNode[]): MenuGroupNode => ({
    groupId: group.menuId,
    displayName: group.displayName,
    icon: group.icon,
    synthetic: false,
    items: itemsOf(group.menuId),
    subGroups
  });
  const nodes: MenuGroupNode[] = topLevel.map((group) =>
    nodeOf(group, (subGroupsOf.get(group.menuId) ?? []).map((sub) => nodeOf(sub, [])))
  );
  const known = new Set(groups.map((group) => group.menuId));
  const ungrouped = leaves.filter((menu) => !menu.groupId || !known.has(menu.groupId));
  if (ungrouped.length > 0) {
    nodes.push({
      groupId: DEFAULT_GROUP_ID,
      displayName: '未分组',
      icon: null,
      synthetic: true,
      items: ungrouped,
      subGroups: []
    });
  }
  return nodes;
}
