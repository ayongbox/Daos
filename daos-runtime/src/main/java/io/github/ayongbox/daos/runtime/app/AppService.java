package io.github.ayongbox.daos.runtime.app;

import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.EffectType;
import io.github.ayongbox.daos.core.metadata.common.MetadataStatus;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.metadata.common.StorageMode;
import io.github.ayongbox.daos.core.metadata.common.SubjectType;
import io.github.ayongbox.daos.core.metadata.identity.RoleBinding;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.identity.RoleScope;
import io.github.ayongbox.daos.core.metadata.permission.PermissionSubject;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.engine.SchemaContentHasher;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * 应用草稿管理。创建应用时同时建立「应用所有者」角色与设计/发布权限，并绑定创建人，
 * 使第一个应用在没有生效快照时也能进入建模。
 */
public final class AppService {

    /** 发布校验配额：与 product-facts 的校验口径一致，表上限为平台默认。 */
    public static final int FIELD_LIMIT = 200;
    public static final int INDEX_LIMIT = 20;
    public static final int RELATION_LIMIT = 30;
    public static final int TABLE_LIMIT = 50;

    private static final String OWNER_ROLE_CODE = "owner";
    private static final List<ActionType> OWNER_ACTIONS = List.of(
            ActionType.VIEW, ActionType.DESIGN, ActionType.PUBLISH,
            ActionType.EXPORT, ActionType.DELETE, ActionType.MANAGE_MEMBER);
    private static final List<ActionType> OWNER_TABLE_ACTIONS = List.of(
            ActionType.READ, ActionType.CREATE, ActionType.UPDATE, ActionType.DELETE);
    private static final List<ActionType> OWNER_FLOW_ACTIONS = List.of(
            ActionType.START, ActionType.APPROVE, ActionType.REJECT, ActionType.WITHDRAW,
            ActionType.TRANSFER, ActionType.ADD_SIGN, ActionType.VIEW);
    private static final List<ActionType> OWNER_FILE_ACTIONS = List.of(
            ActionType.UPLOAD, ActionType.DOWNLOAD, ActionType.DELETE);

    private final MetadataStore metadataStore;
    private final IdentityStore identityStore;
    private final SnapshotStore snapshotStore;
    private final BusinessDomainStore domainStore;
    private final Clock clock;
    private final SchemaContentHasher contentHasher = new SchemaContentHasher();

    /** 兼容构造器：未接入业务域仓储，业务域写入不做受管校验。 */
    public AppService(
            MetadataStore metadataStore,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            Clock clock) {
        this(metadataStore, identityStore, snapshotStore, null, clock);
    }

    public AppService(
            MetadataStore metadataStore,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            BusinessDomainStore domainStore,
            Clock clock) {
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.identityStore = Objects.requireNonNull(identityStore, "identityStore");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.domainStore = domainStore;
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public List<SchemaApp> listDrafts() {
        return metadataStore.findAllDrafts();
    }

    /**
     * 应用的发布状态。生效版本取自快照指针，草稿改动通过内容哈希比对得出，
     * 与草稿记录自身的 status 无关。
     */
    public ReleaseInfo releaseInfo(SchemaApp app) {
        Objects.requireNonNull(app, "app");
        Optional<SchemaSnapshot> active = snapshotStore.findActive(app.id());
        if (active.isEmpty()) {
            return new ReleaseInfo(0L, false);
        }
        SchemaSnapshot snapshot = active.get();
        return new ReleaseInfo(
                snapshot.releaseVersion(),
                !contentHasher.hash(app).equals(snapshot.contentHash()));
    }

    public record ReleaseInfo(long activeReleaseVersion, boolean changedSinceRelease) {
    }

    /**
     * 应用设置视图：身份、存储与共享、配额占用、发布摘要与可选角色。
     */
    public AppSettings settings(String tenantId, String appId) {
        SchemaApp app = requireDraft(appId);
        ReleaseInfo release = releaseInfo(app);
        List<SchemaSnapshot> snapshots = snapshotStore.listByApp(appId);
        SchemaSnapshot active = snapshotStore.findActive(appId).orElse(null);
        SchemaSnapshot latest = snapshots.isEmpty() ? null : snapshots.get(0);
        return new AppSettings(
                app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                app.domain(), app.storageMode().name(), app.shareable(), app.defaultRoleCode(),
                isArchived(app), app.archivedAt(),
                quota(app), release.activeReleaseVersion(), release.changedSinceRelease(),
                latest == null ? null : new ReleaseBrief(
                        latest.releaseVersion(), latest.createdBy(), latest.createdAt()),
                snapshots.size(),
                active == null ? null : new ShareRef(shortId(active.snapshotId()), active.releaseVersion()),
                roles(tenantId, appId));
    }

    /**
     * 保存基本信息、存储与共享、默认角色。传入 null 表示保持不变，字符串空值表示清空。
     */
    public SchemaApp updateSettings(
            String tenantId, String appId, String operator, SettingsCommand command) {
        Objects.requireNonNull(command, "command");
        SchemaApp app = requireDraft(appId);
        String displayName = command.displayName() == null
                ? app.displayName() : command.displayName().trim();
        requireText(displayName, "应用名称");

        StorageMode storageMode = command.storageMode() == null
                ? app.storageMode() : parseStorageMode(command.storageMode());
        boolean shareable = command.shareable() == null ? app.shareable() : command.shareable();
        String defaultRoleCode = command.defaultRoleCode() == null
                ? app.defaultRoleCode() : blankToNull(command.defaultRoleCode());
        if (defaultRoleCode != null && roles(tenantId, appId).stream()
                .noneMatch(role -> role.code().equals(defaultRoleCode))) {
            throw new IllegalArgumentException("默认角色不存在: " + defaultRoleCode);
        }
        // domain 三态：null 不变、空串清空（归未分类）、非空校验受管存在后设置。
        String domain = command.domain() == null
                ? app.domain() : blankToNull(command.domain());
        if (command.domain() != null && domain != null) {
            requireManagedDomain(tenantId, domain);
        }

        String now = Instant.now(clock).toString();
        SchemaApp updated = new SchemaApp(
                app.id(), app.code(), displayName,
                command.description() == null ? app.description() : blankToNull(command.description()),
                command.icon() == null ? app.icon() : blankToNull(command.icon()),
                app.status(), app.tables(), app.forms(), app.views(), app.menus(), app.permissions(),
                app.ext(), app.createdBy(), app.createdAt(), operator, now, app.deleted(),
                app.schemaVersion(), app.owner(), domain,
                storageMode, shareable, defaultRoleCode, app.archivedAt());
        metadataStore.saveDraft(updated);
        return updated;
    }

    /** 归档应用：应用中心隐藏、运行端只读，可由设置页恢复。 */
    public SchemaApp archive(String appId, String operator) {
        return setArchived(appId, operator, Instant.now(clock).toString());
    }

    /** 恢复归档应用。 */
    public SchemaApp restore(String appId, String operator) {
        return setArchived(appId, operator, null);
    }

    /** 运行端写入前置校验：归档应用的写操作一律拒绝。 */
    public void requireWritable(String appId) {
        if (isArchived(requireDraft(appId))) {
            throw new AppArchivedException("应用已归档，运行端为只读");
        }
    }

    private SchemaApp setArchived(String appId, String operator, String archivedAt) {
        SchemaApp app = requireDraft(appId);
        SchemaApp updated = new SchemaApp(
                app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                app.status(), app.tables(), app.forms(), app.views(), app.menus(), app.permissions(),
                app.ext(), app.createdBy(), app.createdAt(), operator,
                Instant.now(clock).toString(), app.deleted(), app.schemaVersion(),
                app.owner(), app.domain(), app.storageMode(), app.shareable(),
                app.defaultRoleCode(), archivedAt);
        metadataStore.saveDraft(updated);
        return updated;
    }

    private SchemaApp requireDraft(String appId) {
        requireText(appId, "应用");
        return metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用不存在: " + appId));
    }

    private static boolean isArchived(SchemaApp app) {
        return app.archivedAt() != null && !app.archivedAt().isBlank();
    }

    private static StorageMode parseStorageMode(String value) {
        try {
            return StorageMode.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException error) {
            throw new IllegalArgumentException("不支持的存储方式: " + value);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String shortId(String id) {
        return id == null ? null : id.substring(0, Math.min(8, id.length()));
    }

    private List<RoleOption> roles(String tenantId, String appId) {
        return identityStore.findRoles(tenantId).stream()
                .filter(role -> appId.equals(role.appId()))
                .filter(role -> !role.deleted() && role.enabled())
                .sorted(Comparator.comparing(RoleDefinition::name))
                .map(role -> new RoleOption(role.code(), role.name()))
                .toList();
    }

    private static QuotaUsage quota(SchemaApp app) {
        int tables = 0;
        int fields = 0;
        int indexes = 0;
        int relations = 0;
        for (var table : app.tables()) {
            if (table.deleted()) {
                continue;
            }
            tables++;
            fields += (int) table.fields().stream().filter(field -> !field.deleted()).count();
            indexes += table.indexes().size();
            relations += table.relations().size();
        }
        return new QuotaUsage(
                tables, TABLE_LIMIT, fields, FIELD_LIMIT,
                indexes, INDEX_LIMIT, relations, RELATION_LIMIT);
    }

    public record QuotaUsage(
            int tables, int tablesLimit,
            int fields, int fieldsLimit,
            int indexes, int indexesLimit,
            int relations, int relationsLimit) {
    }

    public record RoleOption(String code, String name) {
    }

    public record ShareRef(String snapshotId, long releaseVersion) {
    }

    public record ReleaseBrief(long releaseVersion, String createdBy, String createdAt) {
    }

    /**
     * domain 三态：null 不变、空串清空（归未分类）、非空校验受管存在后设置。
     */
    public record SettingsCommand(
            String displayName,
            String description,
            String icon,
            String storageMode,
            Boolean shareable,
            String defaultRoleCode,
            String domain) {
    }

    public record AppSettings(
            String id,
            String code,
            String displayName,
            String description,
            String icon,
            String domain,
            String storageMode,
            boolean shareable,
            String defaultRoleCode,
            boolean archived,
            String archivedAt,
            QuotaUsage quota,
            long activeReleaseVersion,
            boolean changedSinceRelease,
            ReleaseBrief latestRelease,
            int publishCount,
            ShareRef shareRef,
            List<RoleOption> roles) {
    }

    /**
     * 软删除应用：只标记删除，保留迁移台账与物理表。
     * 物理表的回收不属于应用管理，避免误删仍在被引用的数据。
     */
    public void delete(String appId, String operator) {
        requireText(appId, "应用");
        SchemaApp app = metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用不存在: " + appId));
        SchemaApp deleted = new SchemaApp(
                app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                app.status(), app.tables(), app.forms(), app.views(), app.menus(), app.permissions(), app.ext(),
                app.createdBy(), app.createdAt(), operator,
                clock.instant().toString(), true, app.schemaVersion(), app.owner(), app.domain());
        metadataStore.saveDraft(deleted);
    }

    /** 兼容不带业务域的调用方：创建后归「未分类」。 */
    public SchemaApp create(
            String tenantId,
            String memberId,
            String operator,
            String code,
            String displayName,
            String description,
            String icon) {
        return create(tenantId, memberId, operator, code, displayName, description, icon, null);
    }

    public SchemaApp create(
            String tenantId,
            String memberId,
            String operator,
            String code,
            String displayName,
            String description,
            String icon,
            String domain) {
        requireText(tenantId, "租户");
        requireText(memberId, "成员");
        requireText(displayName, "应用名称");
        String resolvedDomain = blankToNull(domain);
        if (resolvedDomain != null) {
            requireManagedDomain(tenantId, resolvedDomain);
        }

        // 普通用户只填名称，编码由服务端生成，作为内部技术标识。
        String resolvedCode = code == null || code.isBlank()
                ? "app_" + Ids.ulid().toLowerCase(Locale.ROOT)
                : code.trim();

        boolean duplicated = metadataStore.findAllDrafts().stream()
                .anyMatch(app -> app.code().equals(resolvedCode) && !app.deleted());
        if (duplicated) {
            throw new IllegalArgumentException("应用编码已存在: " + resolvedCode);
        }

        String now = Instant.now(clock).toString();
        String appId = Ids.ulid();

        RoleDefinition ownerRole = new RoleDefinition(
                Ids.ulid(), tenantId, appId, OWNER_ROLE_CODE, "应用所有者", RoleScope.APPLICATION,
                "创建应用时自动生成", true, Map.of(),
                operator, now, operator, now, false, 1);
        identityStore.saveRole(ownerRole);
        identityStore.saveBinding(new RoleBinding(
                Ids.ulid(), tenantId, ownerRole.id(), memberId, Map.of(),
                operator, now, operator, now, false, 1));

        SchemaPermission ownerPermission = new SchemaPermission(
                Ids.ulid(), appId, "owner_all", "应用所有者权限", null,
                new PermissionSubject(SubjectType.ROLE, ownerRole.id(), false),
                new ResourceRef(ResourceType.APP, resolvedCode, appId, List.of()),
                OWNER_ACTIONS, EffectType.ALLOW, null, null, null,
                100, true, null, null, false, Map.of(),
                operator, now, operator, now, false, 1);

        // 数据表规则不限定 objectCode：权限裁决只比较资源类型与动作，一条规则覆盖应用内所有表。
        SchemaPermission ownerTablePermission = new SchemaPermission(
                Ids.ulid(), appId, "owner_tables", "应用所有者的数据表权限", null,
                new PermissionSubject(SubjectType.ROLE, ownerRole.id(), false),
                new ResourceRef(ResourceType.TABLE, resolvedCode, null, List.of()),
                OWNER_TABLE_ACTIONS, EffectType.ALLOW, null, null, null,
                100, true, null, null, false, Map.of(),
                operator, now, operator, now, false, 1);

        SchemaPermission ownerFlowPermission = new SchemaPermission(
                Ids.ulid(), appId, "owner_flow", "应用所有者的审批权限", null,
                new PermissionSubject(SubjectType.ROLE, ownerRole.id(), false),
                new ResourceRef(ResourceType.FLOW, resolvedCode, null, List.of()),
                OWNER_FLOW_ACTIONS, EffectType.ALLOW, null, null, null,
                100, true, null, null, false, Map.of(),
                operator, now, operator, now, false, 1);

        SchemaPermission ownerFilePermission = new SchemaPermission(
                Ids.ulid(), appId, "owner_files", "应用所有者的文件权限", null,
                new PermissionSubject(SubjectType.ROLE, ownerRole.id(), false),
                new ResourceRef(ResourceType.FILE, resolvedCode, null, List.of()),
                OWNER_FILE_ACTIONS, EffectType.ALLOW, null, null, null,
                100, true, null, null, false, Map.of(),
                operator, now, operator, now, false, 1);

        SchemaApp app = new SchemaApp(
                appId, resolvedCode, displayName, description,
                icon == null || icon.isBlank() ? null : icon.trim(), MetadataStatus.DRAFT,
                List.of(), List.of(), List.of(), List.of(),
                List.of(ownerPermission, ownerTablePermission, ownerFlowPermission, ownerFilePermission), Map.of(),
                operator, now, operator, now, false, 1, operator, resolvedDomain);
        metadataStore.saveDraft(app);
        return app;
    }

    /** 非空业务域必须在受管列表（未软删）中存在。 */
    private void requireManagedDomain(String tenantId, String domain) {
        if (domainStore == null) {
            return;
        }
        boolean managed = domainStore.findByTenant(tenantId).stream()
                .anyMatch(item -> item.code().equals(domain) && !item.deleted());
        if (!managed) {
            throw new IllegalArgumentException("业务域不存在: " + domain);
        }
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + "不能为空");
        }
    }
}
