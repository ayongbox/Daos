package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.runtime.businessdomain.BusinessDomainAdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.operator;
import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 管理后台的业务域管理接口。业务域是租户级的，只要求登录，不做应用级权限校验。
 */
@Tag(name = "业务域管理")
@RestController
@RequestMapping("/api/admin/business-domains")
public class AdminBusinessDomainController {

    private final BusinessDomainAdminService businessDomainAdminService;

    public AdminBusinessDomainController(BusinessDomainAdminService businessDomainAdminService) {
        this.businessDomainAdminService = Objects.requireNonNull(businessDomainAdminService);
    }

    @Operation(summary = "查询业务域列表")
    @GetMapping
    public R<List<BusinessDomainView>> list(HttpServletRequest request) {
        Session session = session(request);
        return R.ok(businessDomainAdminService.list(session.tenantId()).stream()
                .map(BusinessDomainView::of)
                .toList());
    }

    @Operation(summary = "创建业务域")
    @PostMapping
    public R<BusinessDomainView> create(
            @RequestBody CreateBusinessDomainRequest body, HttpServletRequest request) {
        Session session = session(request);
        BusinessDomain domain = businessDomainAdminService.create(
                session.tenantId(), operator(session),
                body.code(), body.name(), body.sortOrder());
        return R.ok(BusinessDomainView.of(domain));
    }

    @Operation(summary = "更新业务域")
    @PutMapping("/{code}")
    public R<BusinessDomainView> update(
            @PathVariable String code,
            @RequestBody UpdateBusinessDomainRequest body,
            HttpServletRequest request) {
        Session session = session(request);
        BusinessDomain domain = businessDomainAdminService.update(
                session.tenantId(), operator(session), code,
                body.name(), body.sortOrder());
        return R.ok(BusinessDomainView.of(domain));
    }

    @Operation(summary = "删除业务域")
    @DeleteMapping("/{code}")
    public R<Void> delete(@PathVariable String code, HttpServletRequest request) {
        Session session = session(request);
        businessDomainAdminService.delete(session.tenantId(), operator(session), code);
        return R.ok(null);
    }

    public record CreateBusinessDomainRequest(String code, String name, Integer sortOrder) {
    }

    /**
     * name / sortOrder 缺省表示不修改。
     */
    public record UpdateBusinessDomainRequest(String name, Integer sortOrder) {
    }

    public record BusinessDomainView(
            String code, String name, Integer sortOrder, boolean deleted) {

        static BusinessDomainView of(BusinessDomain domain) {
            return new BusinessDomainView(
                    domain.code(), domain.name(), domain.sort(), domain.deleted());
        }
    }
}
