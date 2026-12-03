package io.github.ayongbox.daos.web.attachment;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.baseon.core.secure.PermissionChecker;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.file.FileObject;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService.AttachmentContent;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService.AttachmentView;
import io.github.ayongbox.daos.runtime.auth.AuthenticationException;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.web.auth.PermissionContextHolder;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;

/** 合同记录附件、不可变版本与安全内容预览接口。 */
@Tag(name = "记录附件")
@RestController
public class RecordAttachmentController {

    private final RecordAttachmentService attachmentService;
    private final SessionPermissionService permissionService;
    private final PermissionChecker permissionChecker;
    private final AppService appService;

    public RecordAttachmentController(
            RecordAttachmentService attachmentService,
            SessionPermissionService permissionService,
            PermissionChecker permissionChecker,
            AppService appService) {
        this.attachmentService = attachmentService;
        this.permissionService = permissionService;
        this.permissionChecker = permissionChecker;
        this.appService = appService;
    }

    @Operation(summary = "查询记录附件")
    @GetMapping("/api/apps/{appId}/records/{tableId}/{recordId}/attachments")
    public R<List<AttachmentView>> list(
            @PathVariable String appId,
            @PathVariable String tableId,
            @PathVariable String recordId,
            HttpServletRequest request) {
        requirePermission(appId, "table:read");
        return R.ok(attachmentService.list(
                appId, tableId, recordId, context(request, appId)));
    }

    @Operation(summary = "上传记录附件")
    @PostMapping(
            value = "/api/apps/{appId}/records/{tableId}/{recordId}/attachments",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public R<AttachmentView> upload(
            @PathVariable String appId,
            @PathVariable String tableId,
            @PathVariable String recordId,
            @RequestParam("file") MultipartFile file,
            HttpServletRequest request) {
        appService.requireWritable(appId);
        requirePermission(appId, "table:read");
        requirePermission(appId, "file:upload");
        Session session = session(request);
        try (InputStream input = file.getInputStream()) {
            return R.ok(attachmentService.upload(
                    appId, tableId, recordId, file.getOriginalFilename(), file.getContentType(),
                    file.getSize(), input, session.username(), context(request, appId)));
        } catch (IOException error) {
            throw new UncheckedIOException("读取上传文件失败", error);
        }
    }

    @Operation(summary = "新增附件版本")
    @PostMapping(
            value = "/api/apps/{appId}/attachments/{attachmentId}/versions",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public R<AttachmentView> addVersion(
            @PathVariable String appId,
            @PathVariable String attachmentId,
            @RequestParam int expectedCurrentVersion,
            @RequestParam("file") MultipartFile file,
            HttpServletRequest request) {
        appService.requireWritable(appId);
        requirePermission(appId, "table:read");
        requirePermission(appId, "file:upload");
        Session session = session(request);
        try (InputStream input = file.getInputStream()) {
            return R.ok(attachmentService.addVersion(
                    appId, attachmentId, expectedCurrentVersion,
                    file.getOriginalFilename(), file.getContentType(), file.getSize(), input,
                    session.username(), context(request, appId)));
        } catch (IOException error) {
            throw new UncheckedIOException("读取上传文件失败", error);
        }
    }

    @Operation(summary = "获取附件内容")
    @GetMapping("/api/apps/{appId}/attachments/{attachmentId}/content")
    public ResponseEntity<StreamingResponseBody> content(
            @PathVariable String appId,
            @PathVariable String attachmentId,
            @RequestParam(required = false) Integer version,
            @RequestParam(defaultValue = "download") String disposition,
            HttpServletRequest request) {
        requirePermission(appId, "table:read");
        requirePermission(appId, "file:download");
        boolean preview = previewRequested(disposition);
        AttachmentContent content = attachmentService.content(
                appId, attachmentId, version, context(request, appId));
        return stream(content, preview);
    }

    private static ResponseEntity<StreamingResponseBody> stream(
            AttachmentContent content, boolean preview) {
        FileObject file = content.file();
        InputStream input = content.input();
        StreamingResponseBody body = output -> {
            try (input) {
                input.transferTo(output);
            }
        };
        boolean inline = preview
                && RecordAttachmentService.supportsInlinePreview(file.contentType());
        ContentDisposition contentDisposition = (inline
                ? ContentDisposition.inline()
                : ContentDisposition.attachment())
                .filename(file.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .contentLength(file.size())
                .header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition.toString())
                .header(HttpHeaders.CACHE_CONTROL, "private, no-store")
                .header("X-Content-Type-Options", "nosniff")
                .body(body);
    }

    private static boolean previewRequested(String disposition) {
        return switch (disposition.toLowerCase(Locale.ROOT)) {
            case "preview" -> true;
            case "download" -> false;
            default -> throw new IllegalArgumentException(
                    "disposition 仅支持 preview 或 download");
        };
    }

    private PermissionContext context(HttpServletRequest request, String appId) {
        PermissionContext cached = PermissionContextHolder.get(request, appId);
        if (cached != null) {
            return cached;
        }
        PermissionContext resolved = permissionService.resolve(session(request), appId);
        PermissionContextHolder.put(request, appId, resolved);
        return resolved;
    }

    private void requirePermission(String appId, String permission) {
        if (!permissionChecker.hasPermission(appId, permission)) {
            throw new AccessDeniedException("无权限执行 " + permission);
        }
    }

    private static Session session(HttpServletRequest request) {
        Object value = request.getAttribute(SessionAuthInterceptor.SESSION_ATTRIBUTE);
        if (value instanceof Session session) {
            return session;
        }
        throw new AuthenticationException("未登录或会话已过期");
    }
}
