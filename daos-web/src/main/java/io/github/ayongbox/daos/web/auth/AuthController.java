package io.github.ayongbox.daos.web.auth;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.runtime.auth.AuthenticationException;
import io.github.ayongbox.daos.runtime.auth.AuthenticationService;
import io.github.ayongbox.daos.web.support.BearerTokens;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import java.util.Objects;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 登录、登出与当前会话查询。
 */
@Tag(name = "登录与会话")
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationService authenticationService;
    private final IdentityStore identityStore;

    public AuthController(AuthenticationService authenticationService, IdentityStore identityStore) {
        this.authenticationService = Objects.requireNonNull(authenticationService);
        this.identityStore = Objects.requireNonNull(identityStore);
    }

    /** 当前成员展示名：优先 displayName，其次 username，都缺失回退 username。 */
    private String resolveDisplayName(Session session) {
        String memberId = session.memberId();
        if (memberId == null || memberId.isBlank()) {
            return session.username();
        }
        return identityStore.findMember(session.tenantId(), memberId)
                .map(member -> {
                    if (member.displayName() != null && !member.displayName().isBlank()) {
                        return member.displayName();
                    }
                    return member.username();
                })
                .orElse(session.username());
    }

    @Operation(summary = "账号密码登录")
    @PostMapping("/login")
    public R<LoginResponse> login(@RequestBody LoginRequest body, HttpServletRequest request) {
        requireText(body.tenantId(), "tenantId");
        requireText(body.username(), "username");
        requireText(body.password(), "password");

        AuthenticationService.LoginResult result = authenticationService.login(
                body.tenantId(), body.username(), body.password(),
                request.getRemoteAddr(), request.getHeader("User-Agent"));
        Session session = result.session();
        return R.ok(new LoginResponse(
                result.token(), session.tenantId(), session.subjectId(), session.expiresAt()));
    }

    @Operation(summary = "退出当前登录")
    @PostMapping("/logout")
    public R<Void> logout(HttpServletRequest request) {
        String token = BearerTokens.resolve(request)
                .orElseThrow(() -> new AuthenticationException("缺少访问令牌"));
        authenticationService.logout(token);
        return R.ok();
    }

    @Operation(summary = "查询当前会话")
    @GetMapping("/me")
    public R<SessionView> me(HttpServletRequest request) {
        Session session = (Session) request.getAttribute(SessionAuthInterceptor.SESSION_ATTRIBUTE);
        if (session == null) {
            throw new AuthenticationException("未登录或会话已过期");
        }
        return R.ok(SessionView.of(session, resolveDisplayName(session)));
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " 不能为空");
        }
    }
}
