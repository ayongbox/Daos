package io.github.ayongbox.daos.runtime.demo;

import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.ir.AggregateFunction;
import io.github.ayongbox.daos.core.ir.FilterNode;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.QueryRequest;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.core.metadata.common.ConditionOperator;
import io.github.ayongbox.daos.core.metadata.common.DictSource;
import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;
import io.github.ayongbox.daos.core.metadata.common.IndexType;
import io.github.ayongbox.daos.core.metadata.common.MetadataStatus;
import io.github.ayongbox.daos.core.metadata.common.OnDeleteAction;
import io.github.ayongbox.daos.core.metadata.common.RelationType;
import io.github.ayongbox.daos.core.metadata.common.SortDirection;
import io.github.ayongbox.daos.core.metadata.common.StorageMode;
import io.github.ayongbox.daos.core.metadata.common.TableKind;
import io.github.ayongbox.daos.core.metadata.common.TableOwnership;
import io.github.ayongbox.daos.core.metadata.field.FieldConfig;
import io.github.ayongbox.daos.core.metadata.field.FieldConstraints;
import io.github.ayongbox.daos.core.metadata.field.FieldUiHint;
import io.github.ayongbox.daos.core.metadata.field.OptionItem;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.form.FormComponent;
import io.github.ayongbox.daos.core.metadata.form.FormField;
import io.github.ayongbox.daos.core.metadata.form.FormType;
import io.github.ayongbox.daos.core.metadata.form.SchemaForm;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.identity.RoleBinding;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.menu.MenuType;
import io.github.ayongbox.daos.core.metadata.menu.SchemaMenu;
import io.github.ayongbox.daos.core.metadata.table.IndexDef;
import io.github.ayongbox.daos.core.metadata.table.RelationDef;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.table.TableOptions;
import io.github.ayongbox.daos.core.metadata.view.SchemaView;
import io.github.ayongbox.daos.core.metadata.view.ViewAggregation;
import io.github.ayongbox.daos.core.metadata.view.ViewColumn;
import io.github.ayongbox.daos.core.metadata.view.ViewSort;
import io.github.ayongbox.daos.core.metadata.view.ViewType;
import io.github.ayongbox.daos.core.pipeline.dialect.SqlDialect;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaNormalizer;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.DataWriteService;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * 仅由开发环境 ApplicationRunner 调用的 P4 真实示例。所有业务写入都经过运行态服务，
 * 固定记录 id 使重启可去重；物理表只用于判断记录是否已存在（包括软删除），不直接写业务数据。
 */
public final class P4DemoSeedService {

    public static final String APP_CODE = "p4_contract";
    public static final String APP_NAME = "P4 示例";
    public static final String SEED_KEY = "p4-contract-v1";
    /** 演示应用「P4 示例」所属业务域。 */
    private static final String DOMAIN_SUPPLY = "supply";
    public static final String PURCHASE_TABLE_ID = "p4_purchase";
    public static final String CONTRACT_TABLE_ID = "p4_contracts";

    private static final String PURCHASE_NO = "p4_pr_no";
    private static final String PURCHASE_TITLE = "p4_pr_title";
    private static final String PURCHASE_AMOUNT = "p4_pr_amount";
    private static final String PURCHASE_STATUS = "p4_pr_status";
    private static final String PURCHASE_REASON = "p4_pr_reason";
    private static final String PURCHASE_DATE = "p4_pr_date";
    private static final String CONTRACT_NO = "p4_ct_no";
    private static final String CONTRACT_TITLE = "p4_ct_title";
    private static final String CONTRACT_SUPPLIER = "p4_ct_supplier";
    private static final String CONTRACT_AMOUNT = "p4_ct_amount";
    private static final String CONTRACT_STATUS = "p4_ct_status";
    private static final String CONTRACT_DATE = "p4_ct_date";
    private static final String CONTRACT_REQUEST = "p4_ct_request";
    private static final String PDF_V1 = "p4-contract-v1.pdf";
    private static final String PDF_V2 = "p4-contract-v2.pdf";
    private static final String PNG = "p4-contract.png";

    private final AppService appService;
    private final MetadataStore metadataStore;
    private final IdentityStore identityStore;
    private final SnapshotStore snapshotStore;
    private final BusinessDomainStore domainStore;
    private final ReleasePreflightService preflightService;
    private final ReleaseExecutionService executionService;
    private final DataWriteService writeService;
    private final DataQueryService queryService;
    private final SessionPermissionService permissionService;
    private final ApprovalService approvalService;
    private final RecordAttachmentService attachmentService;
    private final DataAccessFacade dataAccess;
    private final SqlDialect dialect;
    private final Clock clock;
    private final Duration publishTimeout;
    private final SchemaNormalizer normalizer = new SchemaNormalizer();

    public P4DemoSeedService(
            AppService appService,
            MetadataStore metadataStore,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            BusinessDomainStore domainStore,
            ReleasePreflightService preflightService,
            ReleaseExecutionService executionService,
            DataWriteService writeService,
            DataQueryService queryService,
            SessionPermissionService permissionService,
            ApprovalService approvalService,
            RecordAttachmentService attachmentService,
            DataAccessFacade dataAccess,
            SqlDialect dialect,
            Clock clock,
            Duration publishTimeout) {
        this.appService = Objects.requireNonNull(appService, "appService");
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.identityStore = Objects.requireNonNull(identityStore, "identityStore");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.domainStore = Objects.requireNonNull(domainStore, "domainStore");
        this.preflightService = Objects.requireNonNull(preflightService, "preflightService");
        this.executionService = Objects.requireNonNull(executionService, "executionService");
        this.writeService = Objects.requireNonNull(writeService, "writeService");
        this.queryService = Objects.requireNonNull(queryService, "queryService");
        this.permissionService = Objects.requireNonNull(permissionService, "permissionService");
        this.approvalService = Objects.requireNonNull(approvalService, "approvalService");
        this.attachmentService = Objects.requireNonNull(attachmentService, "attachmentService");
        this.dataAccess = Objects.requireNonNull(dataAccess, "dataAccess");
        this.dialect = Objects.requireNonNull(dialect, "dialect");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.publishTimeout = Objects.requireNonNull(publishTimeout, "publishTimeout");
        if (publishTimeout.isNegative() || publishTimeout.isZero()) {
            throw new IllegalArgumentException("P4 示例发布等待时间必须大于 0");
        }
    }

    public record SeedResult(
            String appId,
            boolean newlyCreated,
            boolean alreadyDeleted,
            String approverMemberId) {
    }

    private enum Desired { DRAFT, PENDING, APPROVED, REJECTED }

    private record RecordState(boolean exists, Map<String, Object> visible) {
        boolean deletedOrInvisible() {
            return exists && visible == null;
        }
    }

    public SeedResult run(String tenantId, String startupMemberId) {
        requireText(tenantId, "P4 示例租户");
        requireText(startupMemberId, "P4 示例启动成员");
        ensureBusinessDomains(tenantId, startupMemberId);
        List<SchemaApp> candidates = metadataStore.findAllByCodeIncludingDeleted(APP_CODE);
        Optional<SchemaApp> existing = candidates.stream().filter(app -> !app.deleted()).findFirst();
        if (existing.isPresent() && !SEED_KEY.equals(existing.get().ext().get("seedKey"))) {
            throw new IllegalStateException("应用编码 p4_contract 已存在且不是 P4 示例，拒绝覆盖");
        }
        if (existing.isEmpty()) {
            Optional<SchemaApp> deletedSeed = candidates.stream()
                    .filter(SchemaApp::deleted)
                    .filter(app -> SEED_KEY.equals(app.ext().get("seedKey")))
                    .findFirst();
            if (deletedSeed.isPresent()) {
                return new SeedResult(deletedSeed.get().id(), false, true, null);
            }
        }

        OrgMember initiator = requireActiveMember(tenantId, startupMemberId);
        OrgMember approver = identityStore.findMembers(tenantId).stream()
                .filter(OrgMember::active)
                .filter(member -> !member.id().equals(startupMemberId))
                .min(Comparator.comparing(OrgMember::id))
                .orElse(initiator);

        boolean created = existing.isEmpty();
        SchemaApp app = existing.orElseGet(() -> createDraft(tenantId, initiator));
        ensureOwnerBinding(tenantId, app.id(), approver, initiator.id());
        publishIfNecessary(tenantId, app, initiator.id());

        Session initiatorSession = session(tenantId, initiator);
        Session approverSession = session(tenantId, approver);
        PermissionContext initiatorContext = permissionService.resolve(initiatorSession, app.id());
        String purchasePhysical = physicalTable(app.id(), PURCHASE_TABLE_ID);
        String contractPhysical = physicalTable(app.id(), CONTRACT_TABLE_ID);

        for (int index = 1; index <= 21; index++) {
            String recordId = purchaseId(index);
            RecordState state = ensurePurchase(
                    app.id(), recordId, index, initiatorContext, purchasePhysical);
            if (state.deletedOrInvisible()) {
                continue;
            }
            ensureApproval(app.id(), recordId, index, desired(index),
                    initiatorSession, approverSession, approver.id().equals(initiator.id()));
        }
        for (int index = 1; index <= 6; index++) {
            ensureContract(app.id(), contractId(index), index, initiatorContext, contractPhysical);
        }
        seedAttachments(app.id(), contractId(1), initiatorSession, initiatorContext, contractPhysical);
        return new SeedResult(app.id(), created, false, approver.id());
    }

    private SchemaApp createDraft(String tenantId, OrgMember initiator) {
        SchemaApp base = appService.create(
                tenantId, initiator.id(), initiator.id(), APP_CODE, APP_NAME,
                "P4 运行态验收：动态视图、单活动审批与合同附件版本", "FileCheck", DOMAIN_SUPPLY);
        SchemaApp draft = buildDraft(base);
        metadataStore.saveDraft(draft);
        return draft;
    }

    /** 幂等预置演示业务域：同编码已存在（含软删）时不覆盖用户的改名、排序或删除。 */
    private void ensureBusinessDomains(String tenantId, String operator) {
        seedDomain(tenantId, operator, DOMAIN_SUPPLY, "采购与供应链", 1);
        seedDomain(tenantId, operator, "customer", "客户与服务", 2);
        seedDomain(tenantId, operator, "org", "组织与财务", 3);
    }

    private void seedDomain(String tenantId, String operator, String code, String name, int sort) {
        if (domainStore.find(tenantId, code).isPresent()) {
            return;
        }
        String now = clock.instant().toString();
        domainStore.save(new BusinessDomain(
                tenantId, code, name, sort, operator, now, operator, now, false, 1));
    }

    private void ensureOwnerBinding(
            String tenantId, String appId, OrgMember approver, String operator) {
        RoleDefinition owner = identityStore.findRoles(tenantId).stream()
                .filter(role -> appId.equals(role.appId()) && "owner".equals(role.code())
                        && role.enabled() && !role.deleted())
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("P4 示例缺少 owner 角色"));
        boolean bound = identityStore.findBindings(tenantId, approver.id()).stream()
                .anyMatch(binding -> owner.id().equals(binding.roleId()) && !binding.deleted());
        if (bound) {
            return;
        }
        String now = clock.instant().toString();
        identityStore.saveBinding(new RoleBinding(
                Ids.ulid(), tenantId, owner.id(), approver.id(), Map.of("seedKey", SEED_KEY),
                operator, now, operator, now, false, 1));
    }

    private void publishIfNecessary(String tenantId, SchemaApp app, String operator) {
        if (snapshotStore.findActive(app.id()).isPresent()) {
            return;
        }
        ReleaseTask running = executionService.findLatest(app.id())
                .filter(task -> task.status() == ReleaseTask.Status.RUNNING)
                .orElse(null);
        if (running == null) {
            ReleasePreflightService.PreflightReport report =
                    preflightService.preflight(tenantId, app.id(), true);
            List<String> acknowledged = report.allChecks().stream()
                    .filter(check -> check.status() == ReleasePreflightService.CheckStatus.WARNING
                            || (check.status() == ReleasePreflightService.CheckStatus.BLOCKER
                            && check.bypassable()))
                    .map(ReleasePreflightService.CheckItem::code)
                    .toList();
            running = executionService.start(
                    tenantId, app.id(), operator, new ReleaseExecutionService.StartCommand(
                            report.draftHash(), report.activeSnapshotId(), "P4 示例首次发布", acknowledged));
        }
        awaitPublished(running.taskId());
    }

    private void awaitPublished(String taskId) {
        long deadline = System.nanoTime() + publishTimeout.toNanos();
        while (System.nanoTime() < deadline) {
            ReleaseTask task = executionService.findById(taskId)
                    .orElseThrow(() -> new IllegalStateException("P4 示例发布任务不存在: " + taskId));
            if (task.status() == ReleaseTask.Status.SUCCEEDED) {
                return;
            }
            if (task.status() != ReleaseTask.Status.RUNNING) {
                throw new IllegalStateException("P4 示例发布失败: " + task.status()
                        + (task.error() == null ? "" : "； " + task.error()));
            }
            try {
                Thread.sleep(25L);
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("等待 P4 示例发布时被中断", error);
            }
        }
        throw new IllegalStateException("等待 P4 示例发布超时: " + publishTimeout);
    }

    private RecordState ensurePurchase(
            String appId, String recordId, int index,
            PermissionContext permissions, String physicalTable) {
        RecordState current = recordState(appId, PURCHASE_TABLE_ID, recordId, permissions, physicalTable);
        if (current.exists()) {
            return current;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("id", recordId);
        values.put("request_no", "PR-2026-%03d".formatted(index));
        values.put("title", "采购申请 %02d · %s".formatted(index, switch (desired(index)) {
            case DRAFT -> "需求确认";
            case PENDING -> "预算审批";
            case APPROVED -> "审批通过";
            case REJECTED -> "补充材料";
        }));
        values.put("amount", BigDecimal.valueOf(1200L + index * 735L, 2));
        values.put("approval_status", "DRAFT");
        values.put("reject_reason", null);
        values.put("request_date", "2026-11-%02d".formatted(index));
        writeService.insert(appId, PURCHASE_TABLE_ID, values, permissions);
        return recordState(appId, PURCHASE_TABLE_ID, recordId, permissions, physicalTable);
    }

    private void ensureApproval(
            String appId, String recordId, int index, Desired desired,
            Session initiator, Session approver, boolean singleMember) {
        if (desired == Desired.DRAFT) {
            return;
        }
        Optional<ApprovalService.Detail> existing =
                approvalService.byRecord(initiator, appId, PURCHASE_TABLE_ID, recordId);
        if (existing.isPresent()) {
            return;
        }
        Map<String, Object> record = visibleRecord(initiator, appId, recordId);
        ApprovalService.Detail detail = approvalService.start(
                initiator, appId, new ApprovalService.StartCommand(
                        PURCHASE_TABLE_ID, recordId, "采购审批 PR-2026-%03d".formatted(index),
                        approver.memberId(), clock.instant().plus(Duration.ofDays(3)).toString(),
                        version(record)));
        String instanceId = detail.instance().id();
        if (desired == Desired.PENDING && !singleMember && index == 7) {
            approvalService.transfer(approver, appId, instanceId, action(detail,
                    "转交采购负责人继续核验", initiator.memberId()));
            return;
        }
        if (desired == Desired.PENDING && !singleMember && index == 8) {
            approvalService.addSign(approver, appId, instanceId, action(detail,
                    "后加签采购负责人复核", initiator.memberId()));
            return;
        }
        Session finisher = approver;
        if (desired == Desired.APPROVED && !singleMember && index == 13) {
            detail = approvalService.addSign(approver, appId, instanceId, action(detail,
                    "后加签采购负责人确认", initiator.memberId()));
            finisher = initiator;
        }
        if (desired == Desired.APPROVED) {
            approvalService.approve(finisher, appId, instanceId, action(detail,
                    "预算与采购材料核验通过", null));
        } else if (desired == Desired.REJECTED) {
            approvalService.reject(approver, appId, instanceId, action(detail,
                    "报价材料不完整，请补充三家供应商比价单", null));
        }
    }

    private static ApprovalService.ActionCommand action(
            ApprovalService.Detail detail, String comment, String targetMemberId) {
        return new ApprovalService.ActionCommand(
                detail.instance().version(), detail.recordVersion(), comment, targetMemberId, null);
    }

    private void ensureContract(
            String appId, String recordId, int index,
            PermissionContext permissions, String physicalTable) {
        if (recordState(appId, CONTRACT_TABLE_ID, recordId, permissions, physicalTable).exists()) {
            return;
        }
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("id", recordId);
        values.put("contract_no", "HT-2026-%03d".formatted(index));
        values.put("title", "采购合同 %02d".formatted(index));
        values.put("supplier", List.of("远山科技", "澄明供应链", "恒星办公").get((index - 1) % 3));
        values.put("amount", BigDecimal.valueOf(8800L + index * 1260L, 2));
        values.put("contract_status", switch (index) {
            case 1, 2 -> "NEGOTIATION";
            case 3, 4 -> "SIGNING";
            default -> "SIGNED";
        });
        values.put("sign_date", "2026-11-%02d".formatted(20 + index));
        values.put("purchase_request_id", purchaseId(12 + index));
        writeService.insert(appId, CONTRACT_TABLE_ID, values, permissions);
    }

    private void seedAttachments(
            String appId, String recordId, Session session,
            PermissionContext permissions, String physicalTable) {
        RecordState state = recordState(appId, CONTRACT_TABLE_ID, recordId, permissions, physicalTable);
        if (!state.exists() || state.deletedOrInvisible()) {
            return;
        }
        List<RecordAttachmentService.AttachmentView> attachments =
                attachmentService.list(appId, CONTRACT_TABLE_ID, recordId, permissions);
        RecordAttachmentService.AttachmentView pdf = attachments.stream()
                .filter(item -> hasFile(item, PDF_V1) || hasFile(item, PDF_V2))
                .findFirst()
                .orElse(null);
        if (pdf == null) {
            byte[] bytes = pdf("P4 Contract - version 1");
            pdf = attachmentService.upload(
                    appId, CONTRACT_TABLE_ID, recordId, PDF_V1, "application/pdf", bytes.length,
                    new ByteArrayInputStream(bytes), session.memberId(), permissions);
        }
        if (!hasFile(pdf, PDF_V2) && pdf.currentVersion() == 1) {
            byte[] bytes = pdf("P4 Contract - version 2");
            attachmentService.addVersion(
                    appId, pdf.id(), 1, PDF_V2, "application/pdf", bytes.length,
                    new ByteArrayInputStream(bytes), session.memberId(), permissions);
        }
        boolean hasPng = attachments.stream().anyMatch(item -> hasFile(item, PNG));
        if (!hasPng) {
            byte[] bytes = png();
            attachmentService.upload(
                    appId, CONTRACT_TABLE_ID, recordId, PNG, "image/png", bytes.length,
                    new ByteArrayInputStream(bytes), session.memberId(), permissions);
        }
    }

    private static boolean hasFile(
            RecordAttachmentService.AttachmentView attachment, String fileName) {
        return attachment.versions().stream().anyMatch(version -> fileName.equals(version.fileName()));
    }

    private Map<String, Object> visibleRecord(Session session, String appId, String recordId) {
        PermissionContext context = permissionService.resolve(session, appId);
        return queryService.query(
                        appId, PURCHASE_TABLE_ID, new QueryRequest(
                                List.of(), new FilterNode.Compare("id", ConditionOperator.EQ, List.of(recordId)),
                                List.of(), 1, 1), context)
                .stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("P4 示例记录不可见: " + recordId));
    }

    private RecordState recordState(
            String appId, String tableId, String recordId,
            PermissionContext permissions, String physicalTable) {
        boolean exists = !dataAccess.query(new SqlStatement(
                "SELECT " + dialect.quote("id") + " FROM " + dialect.quote(physicalTable)
                        + " WHERE " + dialect.quote("id") + " = ?",
                List.of(recordId))).isEmpty();
        if (!exists) {
            return new RecordState(false, null);
        }
        Map<String, Object> visible = queryService.query(
                        appId, tableId, new QueryRequest(
                                List.of(), new FilterNode.Compare("id", ConditionOperator.EQ, List.of(recordId)),
                                List.of(), 1, 1), permissions)
                .stream().findFirst().orElse(null);
        return new RecordState(true, visible);
    }

    private String physicalTable(String appId, String tableId) {
        SchemaSnapshot snapshot = snapshotStore.findActive(appId)
                .orElseThrow(() -> new IllegalStateException("P4 示例尚未发布: " + appId));
        return normalizer.normalize(
                        snapshot.appCode(), snapshot.snapshotId(), snapshot.releaseVersion(), snapshot.app().tables())
                .requireTable(tableId).physicalName();
    }

    private OrgMember requireActiveMember(String tenantId, String memberId) {
        OrgMember member = identityStore.findMember(tenantId, memberId)
                .orElseThrow(() -> new IllegalArgumentException("P4 示例启动成员不存在: " + memberId));
        if (!member.active()) {
            throw new IllegalArgumentException("P4 示例启动成员必须处于 ACTIVE 状态: " + memberId);
        }
        return member;
    }

    private Session session(String tenantId, OrgMember member) {
        Instant now = clock.instant();
        return new Session(
                "p4-seed-" + member.id(), tenantId, member.id(), member.username(), member.id(),
                "p4-seed-not-a-login-token", now, now.plus(Duration.ofHours(1)), null, "p4-seed");
    }

    private static Desired desired(int index) {
        if (index <= 6) return Desired.DRAFT;
        if (index <= 12) return Desired.PENDING;
        if (index <= 17) return Desired.APPROVED;
        return Desired.REJECTED;
    }

    private static long version(Map<String, Object> record) {
        if (record.get("version") instanceof Number number) {
            return number.longValue();
        }
        throw new IllegalStateException("P4 示例记录缺少版本号");
    }

    private static String purchaseId(int index) {
        return "p4_pr_%03d".formatted(index);
    }

    private static String contractId(int index) {
        return "p4_ct_%03d".formatted(index);
    }

    private SchemaApp buildDraft(SchemaApp base) {
        String appId = base.id();
        String now = base.updatedAt();
        List<SchemaField> purchaseFields = List.of(
                text(appId, PURCHASE_TABLE_ID, PURCHASE_NO, "request_no", "采购单号", true),
                text(appId, PURCHASE_TABLE_ID, PURCHASE_TITLE, "title", "采购事项", true),
                decimal(appId, PURCHASE_TABLE_ID, PURCHASE_AMOUNT, "amount", "采购金额"),
                select(appId, PURCHASE_TABLE_ID, PURCHASE_STATUS, "approval_status", "审批状态",
                        List.of("DRAFT", "PENDING", "APPROVED", "REJECTED", "WITHDRAWN")),
                longText(appId, PURCHASE_TABLE_ID, PURCHASE_REASON, "reject_reason", "驳回原因"),
                date(appId, PURCHASE_TABLE_ID, PURCHASE_DATE, "request_date", "申请日期"));
        List<SchemaField> contractFields = List.of(
                text(appId, CONTRACT_TABLE_ID, CONTRACT_NO, "contract_no", "合同编号", true),
                text(appId, CONTRACT_TABLE_ID, CONTRACT_TITLE, "title", "合同名称", true),
                text(appId, CONTRACT_TABLE_ID, CONTRACT_SUPPLIER, "supplier", "供应商", true),
                decimal(appId, CONTRACT_TABLE_ID, CONTRACT_AMOUNT, "amount", "合同金额"),
                select(appId, CONTRACT_TABLE_ID, CONTRACT_STATUS, "contract_status", "合同状态",
                        List.of("NEGOTIATION", "SIGNING", "SIGNED")),
                date(appId, CONTRACT_TABLE_ID, CONTRACT_DATE, "sign_date", "签署日期"),
                relation(appId, CONTRACT_TABLE_ID, CONTRACT_REQUEST, "purchase_request_id", "关联采购单"));
        RelationDef relation = new RelationDef(
                "p4_rel_contract_purchase", "contract_purchase", "合同所属采购单", RelationType.MANY_TO_ONE,
                CONTRACT_TABLE_ID, PURCHASE_TABLE_ID, CONTRACT_REQUEST, null, null,
                OnDeleteAction.RESTRICT, OnDeleteAction.RESTRICT, false, null, null, true);
        SchemaTable purchase = table(appId, PURCHASE_TABLE_ID, "purchase_requests", "采购单",
                PURCHASE_TITLE, purchaseFields,
                List.of(new IndexDef("p4_idx_pr_no", "uq_p4_pr_no", List.of("request_no"), true,
                        IndexType.BTREE, null, "P4 固定业务键")), List.of(), now);
        SchemaTable contract = table(appId, CONTRACT_TABLE_ID, "contracts", "合同",
                CONTRACT_TITLE, contractFields,
                List.of(new IndexDef("p4_idx_ct_no", "uq_p4_ct_no", List.of("contract_no"), true,
                        IndexType.BTREE, null, "P4 固定业务键")), List.of(relation), now);
        List<SchemaForm> forms = List.of(
                form(appId, "p4_purchase_form", PURCHASE_TABLE_ID, "purchase_form", "采购单表单", purchaseFields, now),
                form(appId, "p4_contract_form", CONTRACT_TABLE_ID, "contract_form", "合同表单", contractFields, now));
        List<SchemaView> views = List.of(
                view(appId, "p4_purchase_view", PURCHASE_TABLE_ID, "purchase_list", "采购审批台",
                        purchaseFields, PURCHASE_STATUS, PURCHASE_AMOUNT, now),
                view(appId, "p4_contract_view", CONTRACT_TABLE_ID, "contract_list", "合同台账",
                        contractFields, CONTRACT_STATUS, CONTRACT_AMOUNT, now));
        List<SchemaMenu> menus = List.of(
                menu(appId, "p4_menu_purchase", "purchases", "采购审批", "p4_purchase_view", 1, now),
                menu(appId, "p4_menu_contract", "contracts", "合同台账", "p4_contract_view", 2, now));
        return new SchemaApp(
                appId, base.code(), base.displayName(), base.description(), base.icon(), MetadataStatus.DRAFT,
                List.of(purchase, contract), forms, views, menus, base.permissions(), Map.of("seedKey", SEED_KEY),
                base.createdBy(), base.createdAt(), base.updatedBy(), now, false, base.schemaVersion(),
                base.owner(), base.domain(), base.storageMode(), base.shareable(), base.defaultRoleCode(), null);
    }

    private static SchemaTable table(
            String appId, String tableId, String code, String name, String nameFieldId,
            List<SchemaField> fields, List<IndexDef> indexes, List<RelationDef> relations, String now) {
        return new SchemaTable(
                tableId, appId, TableOwnership.APPLICATION, false, StorageMode.PHYSICAL, List.of(), null,
                code, name, null, null, null, null, 1, TableKind.MAIN, MetadataStatus.DRAFT,
                false, nameFieldId, List.of(), nameFieldId, SortDirection.ASC, TableOptions.defaults(),
                fields, indexes, relations, Map.of("seedKey", SEED_KEY),
                "p4-seed", now, "p4-seed", now, false, 1);
    }

    private static SchemaView view(
            String appId, String viewId, String tableId, String code, String name,
            List<SchemaField> fields, String groupFieldId, String amountFieldId, String now) {
        List<ViewColumn> columns = new ArrayList<>();
        for (int index = 0; index < fields.size(); index++) {
            columns.add(new ViewColumn(fields.get(index).id(), true, null, index));
        }
        return new SchemaView(
                viewId, appId, tableId, code, name, null, ViewType.GRID, columns, List.of(),
                List.of(new ViewSort(groupFieldId, SortDirection.ASC)), List.of(groupFieldId),
                List.of(new ViewAggregation(AggregateFunction.COUNT, null, "记录数"),
                        new ViewAggregation(AggregateFunction.SUM, amountFieldId, "金额合计")),
                List.of(), 10, MetadataStatus.DRAFT, Map.of("seedKey", SEED_KEY),
                "p4-seed", now, "p4-seed", now, false, 1);
    }

    private static SchemaForm form(
            String appId, String formId, String tableId, String code, String name,
            List<SchemaField> fields, String now) {
        List<FormField> items = new ArrayList<>();
        for (int index = 0; index < fields.size(); index++) {
            SchemaField field = fields.get(index);
            items.add(new FormField(
                    formId + "_" + index, field.id(), component(field.logicalType()), field.displayName(),
                    12, 0, index, null, null, null, false, false, false, null, null,
                    Map.of(), Map.of(), List.of(), null, List.of(), 0, 200,
                    false, false, false, false, false, Map.of(), null, null, false, false, 2));
        }
        return new SchemaForm(
                formId, appId, tableId, code, name, null, FormType.RECORD, Map.of(), items,
                List.of(), List.of(), List.of(), MetadataStatus.DRAFT, 1, Map.of("seedKey", SEED_KEY),
                "p4-seed", now, "p4-seed", now, false, 1);
    }

    private static FormComponent component(FieldLogicalType type) {
        return switch (type) {
            case DECIMAL, NUMBER -> FormComponent.CURRENCY;
            case DATE -> FormComponent.DATE;
            case SELECT -> FormComponent.SELECT;
            case RELATION -> FormComponent.RELATION;
            case TEXT_LONG -> FormComponent.TEXTAREA;
            default -> FormComponent.INPUT;
        };
    }

    private static SchemaMenu menu(
            String appId, String id, String code, String name, String viewId, int order, String now) {
        return new SchemaMenu(
                id, appId, code, name, null, MenuType.VIEW, viewId, order, true,
                MetadataStatus.DRAFT, Map.of(), "p4-seed", now, "p4-seed", now, false, 1);
    }

    private static SchemaField text(
            String appId, String tableId, String id, String code, String name, boolean required) {
        return field(appId, tableId, id, code, name, FieldLogicalType.TEXT_SHORT,
                new FieldConfig.TextShortConfig(255, 0, null, null, false), required);
    }

    private static SchemaField longText(
            String appId, String tableId, String id, String code, String name) {
        return field(appId, tableId, id, code, name, FieldLogicalType.TEXT_LONG,
                new FieldConfig.TextLongConfig(2000, 0, 3, false), false);
    }

    private static SchemaField decimal(
            String appId, String tableId, String id, String code, String name) {
        return field(appId, tableId, id, code, name, FieldLogicalType.DECIMAL,
                new FieldConfig.DecimalConfig(18, 2, null, null, "CNY", null, null, true), true);
    }

    private static SchemaField date(
            String appId, String tableId, String id, String code, String name) {
        return field(appId, tableId, id, code, name, FieldLogicalType.DATE,
                new FieldConfig.DateConfig("yyyy-MM-dd", null, null, "day", false), true);
    }

    private static SchemaField select(
            String appId, String tableId, String id, String code, String name, List<String> values) {
        List<OptionItem> options = new ArrayList<>();
        for (int index = 0; index < values.size(); index++) {
            String value = values.get(index);
            options.add(new OptionItem(id + "_" + value, value, switch (value) {
                case "DRAFT" -> "草稿";
                case "PENDING" -> "待审批";
                case "APPROVED" -> "已同意";
                case "REJECTED" -> "已驳回";
                case "WITHDRAWN" -> "已撤回";
                case "NEGOTIATION" -> "商务洽谈";
                case "SIGNING" -> "签署中";
                case "SIGNED" -> "已签署";
                default -> value;
            }, null, null, index, true, false, null));
        }
        return field(appId, tableId, id, code, name, FieldLogicalType.SELECT,
                new FieldConfig.SelectConfig(DictSource.INLINE, null, options, "tag", false, "auto"), false);
    }

    private static SchemaField relation(
            String appId, String tableId, String id, String code, String name) {
        return field(appId, tableId, id, code, name, FieldLogicalType.RELATION,
                new FieldConfig.RelationConfig(PURCHASE_TABLE_ID, PURCHASE_TITLE, false, 1, null,
                        OnDeleteAction.RESTRICT, false, "select", null), true);
    }

    private static SchemaField field(
            String appId, String tableId, String id, String code, String name,
            FieldLogicalType type, FieldConfig config, boolean required) {
        String now = "2026-01-01T00:00:00Z";
        return new SchemaField(
                id, appId, tableId, code, name, null, type, config,
                new FieldConstraints(required, false, false, true, true, true,
                        false, false, true, null, null, false, null),
                FieldUiHint.empty(), MetadataStatus.DRAFT, false, false, 0, null,
                Map.of(), "p4-seed", now, "p4-seed", now, false, 1);
    }

    private static byte[] pdf(String text) {
        List<String> objects = new ArrayList<>();
        objects.add("<< /Type /Catalog /Pages 2 0 R >>");
        objects.add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        objects.add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                + "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
        objects.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
        objects.add(null);
        String stream = "BT /F1 24 Tf 72 720 Td (" + text + ") Tj ET\n";
        objects.set(4, "<< /Length " + stream.getBytes(StandardCharsets.US_ASCII).length
                + " >>\nstream\n" + stream + "endstream");
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.writeBytes("%PDF-1.4\n%DAOS\n".getBytes(StandardCharsets.US_ASCII));
        List<Integer> offsets = new ArrayList<>();
        for (int index = 0; index < objects.size(); index++) {
            offsets.add(output.size());
            output.writeBytes((index + 1 + " 0 obj\n" + objects.get(index) + "\nendobj\n")
                    .getBytes(StandardCharsets.US_ASCII));
        }
        int xref = output.size();
        output.writeBytes(("xref\n0 " + (objects.size() + 1) + "\n")
                .getBytes(StandardCharsets.US_ASCII));
        output.writeBytes("0000000000 65535 f \n".getBytes(StandardCharsets.US_ASCII));
        for (Integer offset : offsets) {
            output.writeBytes(("%010d 00000 n \n".formatted(offset)).getBytes(StandardCharsets.US_ASCII));
        }
        output.writeBytes(("trailer\n<< /Size " + (objects.size() + 1)
                + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n")
                .getBytes(StandardCharsets.US_ASCII));
        return output.toByteArray();
    }

    private static byte[] png() {
        try {
            BufferedImage image = new BufferedImage(480, 240, BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = image.createGraphics();
            graphics.setColor(new Color(241, 245, 249));
            graphics.fillRect(0, 0, image.getWidth(), image.getHeight());
            graphics.setColor(new Color(15, 23, 42));
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 28));
            graphics.drawString("P4 Contract", 40, 90);
            graphics.setColor(new Color(37, 99, 235));
            graphics.fillRect(40, 120, 240, 8);
            graphics.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 18));
            graphics.drawString("Real PNG attachment", 40, 175);
            graphics.dispose();
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            ImageIO.write(image, "png", output);
            return output.toByteArray();
        } catch (IOException error) {
            throw new UncheckedIOException("生成 P4 PNG 失败", error);
        }
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + "不能为空");
        }
    }
}
