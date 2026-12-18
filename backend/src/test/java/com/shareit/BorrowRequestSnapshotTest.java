package com.shareit;

import com.shareit.dto.BorrowResponseDto;
import com.shareit.dto.UserTrustDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.RequestStatus;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.ItemRepository;
import com.shareit.repository.NotificationRepository;
import com.shareit.repository.UserRepository;
import com.shareit.service.AuditLogService;
import com.shareit.service.BorrowRequestService;
import com.shareit.service.FileStorageService;
import com.shareit.service.NotificationService;
import com.shareit.service.UserTrustService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class BorrowRequestSnapshotTest {

    private BorrowRequest sampleBooking() {
        User owner = User.builder()
                .id(1L)
                .fullName("Lender User")
                .email("lender@example.com")
                .phone("9876543210")
                .build();
        User borrower = User.builder()
                .id(2L)
                .fullName("Borrower User")
                .email("borrower@example.com")
                .phone("9123456780")
                .build();
        Item item = Item.builder()
                .id(10L)
                .title("Ladder")
                .category("Home & Kitchen")
                .owner(owner)
                .build();
        return BorrowRequest.builder()
                .id(100L)
                .item(item)
                .borrower(borrower)
                .startDate(LocalDate.now())
                .endDate(LocalDate.now().plusDays(1))
                .status(RequestStatus.ACCEPTED)
                .pickupPhotoUrl("https://share-it-xd01.onrender.com/api/files/blurry-pickup.jpg")
                .pickupConditionNote("Good condition")
                .returnPhotoUrl("https://share-it-xd01.onrender.com/api/files/blurry-return.jpg")
                .returnConditionNote("Returned clean")
                .build();
    }

    private BorrowRequestService createService(BorrowRequest req, List<String> deletedUrls) {
        BorrowRequestRepository borrowRepo = (BorrowRequestRepository) Proxy.newProxyInstance(
                BorrowRequestRepository.class.getClassLoader(),
                new Class<?>[]{BorrowRequestRepository.class},
                (proxy, method, args) -> {
                    if ("findById".equals(method.getName()) && args != null && args.length == 1) {
                        return req.getId().equals(args[0]) ? Optional.of(req) : Optional.empty();
                    }
                    if ("save".equals(method.getName()) && args != null && args.length == 1) {
                        return args[0];
                    }
                    return null;
                }
        );
        ItemRepository itemRepo = (ItemRepository) Proxy.newProxyInstance(
                ItemRepository.class.getClassLoader(),
                new Class<?>[]{ItemRepository.class},
                (p, m, a) -> null
        );
        UserRepository userRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (p, m, args) -> {
                    if ("findByEmail".equals(m.getName()) && args != null && args.length == 1) {
                        String email = String.valueOf(args[0]);
                        if ("lender@example.com".equalsIgnoreCase(email)) {
                            return Optional.of(req.getItem().getOwner());
                        }
                        if ("borrower@example.com".equalsIgnoreCase(email)) {
                            return Optional.of(req.getBorrower());
                        }
                        return Optional.empty();
                    }
                    return null;
                }
        );
        NotificationRepository notifRepo = (NotificationRepository) Proxy.newProxyInstance(
                NotificationRepository.class.getClassLoader(),
                new Class<?>[]{NotificationRepository.class},
                (p, m, a) -> null
        );

        NotificationService notificationService = new NotificationService(notifRepo, userRepo) {
            @Override
            public void sendNotification(User recipient, String title, String message, String type, String link) {
                // No-op in unit test
            }
        };
        UserTrustService userTrustService = new UserTrustService(userRepo, borrowRepo, null, itemRepo) {
            @Override
            public UserTrustDto getTrustScore(Long userId) {
                return null;
            }
        };
        AuditLogService auditLogService = new AuditLogService(null) {
            @Override
            public void log(String action, String entityType, Long entityId, String performedByEmail, String details) {
                // No-op in unit test
            }
        };
        FileStorageService fileStorageService = new FileStorageService("target/test-uploads", null, Optional.empty(), null) {
            @Override
            public void deleteFileByUrl(String fileUrl) {
                deletedUrls.add(fileUrl);
            }
        };

        return new BorrowRequestService(
                borrowRepo,
                itemRepo,
                userRepo,
                notifRepo,
                notificationService,
                userTrustService,
                auditLogService,
                fileStorageService
        );
    }

    @Test
    void lenderCanRemovePickupSnapshotAndDeletesStoredFile() {
        BorrowRequest req = sampleBooking();
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto dto = service.removeConditionSnapshot(100L, "pickup", "lender@example.com");

        assertNull(dto.getPickupPhotoUrl());
        assertEquals("Good condition", dto.getPickupConditionNote());
        assertEquals(List.of("https://share-it-xd01.onrender.com/api/files/blurry-pickup.jpg"), deletedUrls);
    }

    @Test
    void borrowerCanRemoveReturnSnapshot() {
        BorrowRequest req = sampleBooking();
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto dto = service.removeConditionSnapshot(100L, "return", "borrower@example.com");

        assertNull(dto.getReturnPhotoUrl());
        assertEquals("Returned clean", dto.getReturnConditionNote());
        assertEquals(List.of("https://share-it-xd01.onrender.com/api/files/blurry-return.jpg"), deletedUrls);
    }

    @Test
    void borrowerCannotRemovePickupSnapshotAndLenderCannotRemoveReturnSnapshot() {
        BorrowRequest req = sampleBooking();
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        assertThrows(AccessDeniedException.class,
                () -> service.removeConditionSnapshot(100L, "pickup", "borrower@example.com"));
        assertThrows(AccessDeniedException.class,
                () -> service.removeConditionSnapshot(100L, "return", "lender@example.com"));
        assertTrue(deletedUrls.isEmpty());
    }

    @Test
    void invalidStageThrowsIllegalArgument() {
        BorrowRequest req = sampleBooking();
        BorrowRequestService service = createService(req, new ArrayList<>());

        assertThrows(IllegalArgumentException.class,
                () -> service.removeConditionSnapshot(100L, "unknown", "lender@example.com"));
    }
}
