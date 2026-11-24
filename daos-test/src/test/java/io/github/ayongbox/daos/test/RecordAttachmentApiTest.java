package io.github.ayongbox.daos.test;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.test.RecordAttachmentServiceTest.Fixture;
import io.github.ayongbox.daos.web.attachment.RecordAttachmentController;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.github.ayongbox.daos.web.support.ApiExceptionHandler;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class RecordAttachmentApiTest {

    private static final String BASE = "/api/apps/" + RecordAttachmentServiceTest.APP;
    private static final String RECORDS = BASE + "/records/"
            + RecordAttachmentServiceTest.TABLE + "/";

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @TempDir
    Path root;

    private Fixture fixture;
    private MockMvc mvc;
    private Session alice;
    private Session bob;

    @BeforeEach
    void setUp() {
        fixture = Fixture.create(root);
        fixture.insertRecord(RecordAttachmentServiceTest.RECORD, "m-1",
                RecordAttachmentServiceTest.TENANT);
        fixture.insertRecord("record-2", "m-1", RecordAttachmentServiceTest.TENANT);
        alice = fixture.session("m-1", "alice");
        bob = fixture.session("m-2", "bob");
        RecordAttachmentController controller = new RecordAttachmentController(
                fixture.service, fixture.permissionService, fixture.permissionChecker(),
                fixture.appService);
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    @Test
    void uploadsV1V2ListsMetadataAndDownloadsHistoricalContent() throws Exception {
        String attachmentId = attachmentId(upload("v1", "contract-v1.pdf", "application/pdf", alice)
                .andExpect(jsonPath("$.data.currentVersion").value(1))
                .andExpect(jsonPath("$.data.aggregateVersion").value(0))
                .andExpect(jsonPath("$.data.versions[0].fileName").value("contract-v1.pdf"))
                .andExpect(jsonPath("$.data.versions[0].size").value(2))
                .andExpect(jsonPath("$.data.versions[0].uploader").value("alice")));

        addVersion(attachmentId, 1, "v2", "contract-v2.pdf", "application/pdf", alice)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.currentVersion").value(2))
                .andExpect(jsonPath("$.data.aggregateVersion").value(1))
                .andExpect(jsonPath("$.data.versions.length()").value(2))
                .andExpect(jsonPath("$.data.versions[1].fileName").value("contract-v2.pdf"));

        mvc.perform(get(RECORDS + RecordAttachmentServiceTest.RECORD + "/attachments")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].currentVersion").value(2));

        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("version", "1")
                        .param("disposition", "download")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, startsWith("attachment")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"))
                .andExpect(content().bytes("v1".getBytes(StandardCharsets.UTF_8)));

        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("disposition", "preview")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "application/pdf"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, startsWith("inline")));
    }

    @Test
    void staleCurrentVersionReturnsConflict() throws Exception {
        String attachmentId = attachmentId(upload("v1", "contract.pdf", "application/pdf", alice));
        addVersion(attachmentId, 1, "v2", "contract-v2.pdf", "application/pdf", alice)
                .andExpect(status().isOk());

        addVersion(attachmentId, 1, "stale", "stale.pdf", "application/pdf", alice)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(1006));
    }

    @ParameterizedTest
    @ValueSource(strings = {"application/pdf", "image/png", "image/jpeg", "image/webp"})
    void previewWhitelistUsesInlineAndSecurityHeaders(String contentType) throws Exception {
        byte[] bytes = ("content-" + contentType).getBytes(StandardCharsets.UTF_8);
        String attachmentId = attachmentId(upload(bytes, "preview-file", contentType, alice));

        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("disposition", "preview")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, contentType))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, startsWith("inline")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"image/svg+xml", "text/html", "application/octet-stream"})
    void unsafeOrUnknownPreviewFallsBackToAttachment(String contentType) throws Exception {
        String attachmentId = attachmentId(upload("unsafe", "unsafe-file", contentType, alice));

        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("disposition", "preview")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, startsWith("attachment")))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"));
    }

    @Test
    void filePermissionsAreIndependentFromTableRead() throws Exception {
        String attachmentId = attachmentId(upload("v1", "contract.pdf", "application/pdf", alice));

        mvc.perform(get(RECORDS + RecordAttachmentServiceTest.RECORD + "/attachments")
                        .requestAttr(sessionAttribute(), bob))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1));
        upload("denied", "denied.pdf", "application/pdf", bob)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(1003));
        addVersion(attachmentId, 1, "denied", "denied.pdf", "application/pdf", bob)
                .andExpect(status().isForbidden());
        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .requestAttr(sessionAttribute(), bob))
                .andExpect(status().isForbidden());
    }

    @Test
    void attachmentsDoNotLeakAcrossRecordsAndArchivedAppRejectsWrites() throws Exception {
        attachmentId(upload("v1", "contract.pdf", "application/pdf", alice));

        mvc.perform(get(RECORDS + "record-2/attachments")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));

        fixture.appService.archive(RecordAttachmentServiceTest.APP, "tester");
        upload("archived", "archived.pdf", "application/pdf", alice)
                .andExpect(status().isConflict());
    }

    @Test
    void rejectsUnknownDispositionAndMissingVersion() throws Exception {
        String attachmentId = attachmentId(upload("v1", "contract.pdf", "application/pdf", alice));

        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("disposition", "embed")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isBadRequest());
        mvc.perform(get(BASE + "/attachments/" + attachmentId + "/content")
                        .param("version", "9")
                        .requestAttr(sessionAttribute(), alice))
                .andExpect(status().isBadRequest());
    }

    private ResultActions upload(
            String content, String fileName, String contentType, Session session) throws Exception {
        return upload(content.getBytes(StandardCharsets.UTF_8), fileName, contentType, session);
    }

    private ResultActions upload(
            byte[] content, String fileName, String contentType, Session session) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", fileName, contentType, content);
        return mvc.perform(multipart(
                        RECORDS + RecordAttachmentServiceTest.RECORD + "/attachments")
                .file(file)
                .requestAttr(sessionAttribute(), session));
    }

    private ResultActions addVersion(
            String attachmentId,
            int expected,
            String content,
            String fileName,
            String contentType,
            Session session) throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", fileName, contentType, content.getBytes(StandardCharsets.UTF_8));
        return mvc.perform(multipart(BASE + "/attachments/" + attachmentId + "/versions")
                .file(file)
                .param("expectedCurrentVersion", String.valueOf(expected))
                .requestAttr(sessionAttribute(), session));
    }

    private String attachmentId(ResultActions actions) throws Exception {
        MvcResult result = actions.andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString())
                .get("data").get("id").asText();
    }

    private static String sessionAttribute() {
        return SessionAuthInterceptor.SESSION_ATTRIBUTE;
    }
}
