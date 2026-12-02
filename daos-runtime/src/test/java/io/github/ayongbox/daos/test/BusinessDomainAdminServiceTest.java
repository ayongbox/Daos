package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.runtime.businessdomain.BusinessDomainAdminService;
import io.github.ayongbox.daos.runtime.businessdomain.InMemoryBusinessDomainStore;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BusinessDomainAdminServiceTest {

    private static final Clock CLOCK = Clock.fixed(
            Instant.parse("2026-11-25T00:00:00Z"), ZoneOffset.UTC);

    private BusinessDomainAdminService service;

    @BeforeEach
    void setUp() {
        service = new BusinessDomainAdminService(new InMemoryBusinessDomainStore(), CLOCK);
    }

    @Test
    void listsBySortThenCode() {
        service.create("tenant-1", "alice", "org", "组织与财务", 2);
        service.create("tenant-1", "alice", "supply", "采购与供应链", 1);
        service.create("tenant-1", "alice", "aaa", "同排序备用", 2);

        assertEquals(
                List.of("supply", "aaa", "org"),
                service.list("tenant-1").stream().map(BusinessDomain::code).toList());
    }

    @Test
    void rejectsDuplicatedCode() {
        service.create("tenant-1", "alice", "supply", "采购与供应链", 1);

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.create("tenant-1", "alice", "supply", "改名", 9));

        assertTrue(error.getMessage().contains("业务域编码已存在"));
    }

    @Test
    void updateEditsNameAndSortAndKeepsUnchangedFields() {
        service.create("tenant-1", "alice", "supply", "采购与供应链", 1);

        BusinessDomain updated = service.update("tenant-1", "bob", "supply", "采购", 5);
        assertEquals("采购", updated.name());
        assertEquals(5, updated.sort());
        assertEquals("alice", updated.createdBy());

        BusinessDomain kept = service.update("tenant-1", "bob", "supply", null, null);
        assertEquals("采购", kept.name());
        assertEquals(5, kept.sort());

        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.update("tenant-1", "bob", "supply", "  ", null));
        assertTrue(error.getMessage().contains("业务域名称不能为空"));
    }

    @Test
    void deleteSoftDeletesAndCreateRevives() {
        BusinessDomain created = service.create("tenant-1", "alice", "supply", "采购与供应链", 1);

        service.delete("tenant-1", "bob", "supply");
        assertTrue(service.list("tenant-1").isEmpty());

        IllegalArgumentException deleteAgain = assertThrows(IllegalArgumentException.class,
                () -> service.delete("tenant-1", "bob", "supply"));
        assertTrue(deleteAgain.getMessage().contains("业务域不存在"));

        // 复活：沿用原 createdBy/createdAt 与 sort，不覆盖删除前的审计信息。
        BusinessDomain revived = service.create("tenant-1", "carol", "supply", "采购复活", null);
        assertFalse(revived.deleted());
        assertEquals("采购复活", revived.name());
        assertEquals(1, revived.sort());
        assertEquals(created.createdBy(), revived.createdBy());
        assertEquals(created.createdAt(), revived.createdAt());
        assertEquals("carol", revived.updatedBy());
    }

    @Test
    void deleteUnknownCodeIsRejected() {
        IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
                () -> service.delete("tenant-1", "bob", "ghost"));

        assertTrue(error.getMessage().contains("业务域不存在"));
    }
}
