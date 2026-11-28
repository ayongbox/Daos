package io.github.ayongbox.daos.core.metadata.menu;

/**
 * 菜单目标类型。菜单只做导航，不承载权限与数据逻辑。
 */
public enum MenuType {
    VIEW,
    FORM,
    TABLE,
    /** 菜单分组：只承载分组名称与排序，没有导航目标；叶子菜单通过 ext.groupId 归属分组。 */
    GROUP
}
