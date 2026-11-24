package io.github.ayongbox.daos.web.config;

import io.github.ayongbox.daos.core.pipeline.ddl.MigrationCompiler;
import io.github.ayongbox.daos.core.pipeline.dialect.SqlDialect;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.MigrationStore;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.approval.ApprovalRecordWriter;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.approval.ApprovalTaskQueryService;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.engine.PublishService;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.engine.ddl.DefaultMigrationCompiler;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.engine.dialect.PostgresDialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.DataWriteService;
import io.github.ayongbox.daos.runtime.form.FormRenderService;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.menu.MenuService;
import io.github.ayongbox.daos.runtime.relation.RelationService;
import io.github.ayongbox.daos.runtime.subform.SubformService;
import io.github.ayongbox.daos.runtime.view.ViewService;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 数据访问装配。连接池由 Spring Boot 自动配置提供；方言按数据源类型选择，
 * H2 仅用于本地开发与测试，生产仍使用 PostgreSQL。
 */
@Configuration
public class DataConfiguration {

    @Bean
    public SqlDialect sqlDialect(@Value("${spring.datasource.url:}") String jdbcUrl) {
        return jdbcUrl.startsWith("jdbc:h2:")
                ? new H2Dialect()
                : new PostgresDialect();
    }

    @Bean
    public DataQueryService dataQueryService(
            SnapshotStore snapshotStore,
            DataAccessFacade dataAccessFacade,
            SqlDialect sqlDialect,
            AuditLog auditLog) {
        return new DataQueryService(snapshotStore, dataAccessFacade, sqlDialect, auditLog);
    }

    @Bean
    public DataWriteService dataWriteService(
            SnapshotStore snapshotStore,
            DataAccessFacade dataAccessFacade,
            SqlDialect sqlDialect,
            AuditLog auditLog) {
        return new DataWriteService(snapshotStore, dataAccessFacade, sqlDialect, auditLog);
    }

    @Bean
    public PublishService publishService(MetadataStore metadataStore, SnapshotStore snapshotStore) {
        return new PublishService(metadataStore, snapshotStore);
    }

    @Bean
    public FormRenderService formRenderService(SnapshotStore snapshotStore) {
        return new FormRenderService(snapshotStore);
    }

    @Bean
    public RelationService relationService(
            SnapshotStore snapshotStore, DataQueryService dataQueryService) {
        return new RelationService(snapshotStore, dataQueryService);
    }

    @Bean
    public SubformService subformService(
            SnapshotStore snapshotStore,
            DataAccessFacade dataAccessFacade,
            DataQueryService dataQueryService,
            DataWriteService dataWriteService,
            RelationService relationService) {
        return new SubformService(
                snapshotStore, dataAccessFacade, dataQueryService, dataWriteService, relationService);
    }

    @Bean
    public ViewService viewService(SnapshotStore snapshotStore, DataQueryService dataQueryService) {
        return new ViewService(snapshotStore, dataQueryService);
    }

    @Bean
    public ApprovalRecordWriter approvalRecordWriter(
            SnapshotStore snapshotStore, DataAccessFacade dataAccessFacade, SqlDialect sqlDialect) {
        return new ApprovalRecordWriter(snapshotStore, dataAccessFacade, sqlDialect);
    }

    @Bean
    public ApprovalService approvalService(
            ApprovalStore approvalStore,
            ApprovalRecordWriter approvalRecordWriter,
            DataQueryService dataQueryService,
            SessionPermissionService sessionPermissionService,
            PermissionContextFactory permissionContextFactory,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            AppService appService,
            DataAccessFacade dataAccessFacade) {
        return new ApprovalService(approvalStore, approvalRecordWriter, dataQueryService,
                sessionPermissionService, permissionContextFactory, identityStore, snapshotStore,
                appService, dataAccessFacade);
    }

    @Bean
    public ApprovalTaskQueryService approvalTaskQueryService(ApprovalStore approvalStore) {
        return new ApprovalTaskQueryService(approvalStore);
    }

    @Bean
    public MenuService menuService(SnapshotStore snapshotStore) {
        return new MenuService(snapshotStore);
    }

    @Bean
    public MigrationCompiler migrationCompiler() {
        return new DefaultMigrationCompiler();
    }

    @Bean
    public SchemaEvolutionService schemaEvolutionService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            MigrationStore migrationStore,
            MigrationCompiler migrationCompiler,
            DataAccessFacade dataAccessFacade,
            SqlDialect sqlDialect) {
        return new SchemaEvolutionService(
                metadataStore, snapshotStore, migrationStore, migrationCompiler,
                dataAccessFacade, sqlDialect);
    }

    @Bean(destroyMethod = "shutdown")
    public ThreadPoolTaskExecutor releaseTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(100);
        executor.setThreadNamePrefix("daos-release-");
        return executor;
    }

    @Bean
    public ReleasePreflightService releasePreflightService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            AppService appService,
            AppHealthService appHealthService,
            SchemaEvolutionService schemaEvolutionService) {
        return new ReleasePreflightService(
                metadataStore, snapshotStore, appService, appHealthService, schemaEvolutionService);
    }

    @Bean
    public ReleaseExecutionService releaseExecutionService(
            ReleasePreflightService releasePreflightService,
            SchemaEvolutionService schemaEvolutionService,
            SnapshotStore snapshotStore,
            ReleaseTaskStore releaseTaskStore,
            ThreadPoolTaskExecutor releaseTaskExecutor) {
        return new ReleaseExecutionService(
                releasePreflightService, schemaEvolutionService, snapshotStore,
                releaseTaskStore, releaseTaskExecutor);
    }
}
