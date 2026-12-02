package io.github.ayongbox.daos.web.config;

import io.github.ayongbox.daos.core.pipeline.dialect.SqlDialect;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.demo.P4DemoSeedService;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.DataWriteService;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;

import java.time.Clock;
import java.time.Duration;

/** P4 示例只允许在 dev Profile 显式开启，生产配置即使误开同名属性也不会装配。 */
@Configuration
@Profile("dev")
public class P4DemoConfiguration {

    private static final Logger log = LoggerFactory.getLogger(P4DemoConfiguration.class);

    @Bean
    public P4DemoSeedService p4DemoSeedService(
            AppService appService,
            MetadataStore metadataStore,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            BusinessDomainStore businessDomainStore,
            ReleasePreflightService preflightService,
            ReleaseExecutionService executionService,
            DataWriteService writeService,
            DataQueryService queryService,
            SessionPermissionService permissionService,
            ApprovalService approvalService,
            RecordAttachmentService attachmentService,
            DataAccessFacade dataAccess,
            SqlDialect dialect,
            @Value("${daos.p4-demo.publish-timeout:30s}") Duration publishTimeout) {
        return new P4DemoSeedService(
                appService, metadataStore, identityStore, snapshotStore, businessDomainStore,
                preflightService, executionService, writeService, queryService, permissionService,
                approvalService, attachmentService, dataAccess, dialect, Clock.systemUTC(), publishTimeout);
    }

    @Bean
    @Order(Ordered.LOWEST_PRECEDENCE)
    @ConditionalOnProperty(prefix = "daos.p4-demo", name = "enabled", havingValue = "true")
    public ApplicationRunner p4DemoSeedRunner(
            P4DemoSeedService seedService,
            @Value("${daos.p4-demo.tenant-id:}") String tenantId,
            @Value("${daos.p4-demo.member-id:}") String memberId) {
        return args -> {
            P4DemoSeedService.SeedResult result = seedService.run(tenantId, memberId);
            if (result.alreadyDeleted()) {
                log.info("P4 示例已软删除，保持删除状态（应用 {}）", result.appId());
            } else {
                log.info("P4 示例就绪：应用 {}，审批人 {}，新建={}",
                        result.appId(), result.approverMemberId(), result.newlyCreated());
            }
        };
    }
}
