package io.github.ayongbox.daos.web.config;

import io.github.ayongbox.daos.core.spi.AttachmentStore;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.file.FileService;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAttachmentStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.JdbcTemplate;

/** 记录附件独立装配，避免与运行态其他模块的配置变更加载顺序耦合。 */
@Configuration
public class AttachmentConfiguration {

    @Bean
    @DependsOn("jdbcStoreSchema")
    public AttachmentStore attachmentStore(JdbcTemplate jdbcTemplate, JsonCodec jsonCodec) {
        return new JdbcAttachmentStore(jdbcTemplate, jsonCodec);
    }

    @Bean
    public RecordAttachmentService recordAttachmentService(
            AttachmentStore attachmentStore,
            FileService fileService,
            DataQueryService dataQueryService) {
        return new RecordAttachmentService(attachmentStore, fileService, dataQueryService);
    }
}
