package com.shareit;

import com.shareit.dto.BorrowResponseDto;
import com.shareit.dto.UserTrustDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.ItemStatus;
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
import java.time.LocalDateTime;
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
                .status(ItemStatus.BORROWED)
                .owner(owner)
                .build();
        return BorrowRequest.builder()
                .id(100L)
                .item(item)
                .borrower(borrower)
                .startDate(LocalDate.now())
                .endDate(LocalDate.now().plusDays(1))
                .status(RequestStatus.ACCEPTED)
                .pickupOtp("123456")
                .returnOtp("654321")
                .pickupPhotoUrl("https://share-it-xd01.onrender.com/api/files/blurry-pickup.jpg")
                .pickupConditionNote("Good condition")
                .returnPhotoUrl("https://share-it-xd01.onrender.com/api/files/blurry-return.jpg")
                .returnConditionNote("Returned clean")
                .paymentStatus("FREE")
                .build();
    }

    private BorrowRequestService createService(BorrowRequest req, List<String> deletedUrls) {
        BorrowRequestRepository borrowRepo = (BorrowRequestRepository) Proxy.newProxyInstance(
                BorrowRequestRepository.class.getClassLoader(),
                new Class<?>[]{BorrowRequestRepository.class},
                (proxy, method, args) -> {
                    if (("findById".equals(method.getName()) || "findWithLockById".equals(method.getName())) && args != null && args.length == 1) {
                        return req.getId().equals(args[0]) ? Optional.of(req) : Optional.empty();
                    }
                    if ("findByItemIdAndStatus".equals(method.getName()) || "findConflictingAcceptedRequests".equals(method.getName())) {
                        return List.of();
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
                (p, m, args) -> {
                    if ("save".equals(m.getName()) && args != null && args.length == 1) {
                        return args[0];
                    }
                    return null;
                }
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
    void lenderCanRemovePickupSnapshotBeforePickupPinAndDeletesStoredFile() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(null);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto dto = service.removeConditionSnapshot(100L, "pickup", "lender@example.com");

        assertNull(dto.getPickupPhotoUrl());
        assertEquals("Good condition", dto.getPickupConditionNote());
        assertEquals(List.of("https://share-it-xd01.onrender.com/api/files/blurry-pickup.jpg"), deletedUrls);
    }

    @Test
    void pickupSnapshotIsLockedAfterPickupPinVerification() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(LocalDateTime.now());
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        assertThrows(IllegalArgumentException.class,
                () -> service.updateConditionSnapshot(100L, "pickup", "https://share-it-xd01.onrender.com/api/files/new.jpg", "Note", "lender@example.com"));
        assertThrows(IllegalArgumentException.class,
                () -> service.removeConditionSnapshot(100L, "pickup", "lender@example.com"));
        assertTrue(deletedUrls.isEmpty());
    }

    @Test
    void borrowerCanRemoveReturnSnapshotBeforeReturnPinAfterHandover() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(LocalDateTime.now());
        req.setReturnedAt(null);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto dto = service.removeConditionSnapshot(100L, "return", "borrower@example.com");

        assertNull(dto.getReturnPhotoUrl());
        assertEquals("Returned clean", dto.getReturnConditionNote());
        assertEquals(List.of("https://share-it-xd01.onrender.com/api/files/blurry-return.jpg"), deletedUrls);
    }

    @Test
    void returnSnapshotIsLockedAfterReturnPinVerification() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(LocalDateTime.now().minusDays(1));
        req.setReturnedAt(LocalDateTime.now());
        req.setStatus(RequestStatus.RETURNED);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        assertThrows(IllegalArgumentException.class,
                () -> service.updateConditionSnapshot(100L, "return", "https://share-it-xd01.onrender.com/api/files/new.jpg", "Note", "borrower@example.com"));
        assertThrows(IllegalArgumentException.class,
                () -> service.removeConditionSnapshot(100L, "return", "borrower@example.com"));
        assertTrue(deletedUrls.isEmpty());
    }

    @Test
    void returnSnapshotBlockedWhenLenderSkippedPickupAndReturnPinSucceedsWithoutPhotos() {
        BorrowRequest req = sampleBooking();
        req.setPickupPhotoUrl(null);
        req.setReturnPhotoUrl(null);
        req.setHandoverAt(LocalDateTime.now());
        BorrowRequestService service = createService(req, new ArrayList<>());

        assertThrows(IllegalArgumentException.class,
                () -> service.updateConditionSnapshot(100L, "return", "https://share-it-xd01.onrender.com/api/files/ret.jpg", "Clean", "borrower@example.com"));

        BorrowResponseDto returned = service.verifyReturnOtp(100L, "654321", "lender@example.com");
        assertEquals(RequestStatus.RETURNED, returned.getStatus());
    }

    @Test
    void verifyReturnOtpRequiresReturnSnapshotWhenPickupSnapshotExists() {
        BorrowRequest req = sampleBooking();
        req.setReturnPhotoUrl(null);
        req.setHandoverAt(LocalDateTime.now());
        BorrowRequestService service = createService(req, new ArrayList<>());

        assertThrows(IllegalArgumentException.class,
                () -> service.verifyReturnOtp(100L, "654321", "lender@example.com"));

        service.updateConditionSnapshot(100L, "return", "https://share-it-xd01.onrender.com/api/files/ret.jpg", "All good", "borrower@example.com");
        BorrowResponseDto returned = service.verifyReturnOtp(100L, "654321", "lender@example.com");
        assertEquals(RequestStatus.RETURNED, returned.getStatus());
    }

    @Test
    void borrowerCannotModifyPickupSnapshotAndLenderCannotModifyReturnSnapshot() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(null);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        assertThrows(AccessDeniedException.class,
                () -> service.removeConditionSnapshot(100L, "pickup", "borrower@example.com"));
        assertThrows(AccessDeniedException.class,
                () -> service.removeConditionSnapshot(100L, "return", "lender@example.com"));
        assertThrows(AccessDeniedException.class,
                () -> service.updateConditionSnapshot(100L, "pickup", "https://share-it-xd01.onrender.com/api/files/x.jpg", null, "borrower@example.com"));
        assertTrue(deletedUrls.isEmpty());
    }

    @Test
    void lenderCanCancelAcceptedBookingBeforePickupPinAndFreesItem() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(null);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto dto = service.updateRequestStatus(100L, RequestStatus.CANCELLED, "lender@example.com");

        assertEquals(RequestStatus.CANCELLED, dto.getStatus());
        assertEquals(ItemStatus.AVAILABLE, req.getItem().getStatus());
        assertNull(req.getPickupOtp());
        assertNull(req.getReturnOtp());
        assertNull(req.getPickupPhotoUrl());
        assertEquals(List.of("https://share-it-xd01.onrender.com/api/files/blurry-pickup.jpg"), deletedUrls);
    }

    @Test
    void cannotCancelBookingAfterPickupPinHandover() {
        BorrowRequest req = sampleBooking();
        req.setHandoverAt(LocalDateTime.now());
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        assertThrows(IllegalArgumentException.class,
                () -> service.updateRequestStatus(100L, RequestStatus.CANCELLED, "lender@example.com"));
        assertThrows(IllegalArgumentException.class,
                () -> service.updateRequestStatus(100L, RequestStatus.CANCELLED, "borrower@example.com"));
        assertEquals(RequestStatus.ACCEPTED, req.getStatus());
        assertTrue(deletedUrls.isEmpty());
    }

    @Test
    void doubleAcceptIsIdempotentAndDoesNotDuplicateStatusTransition() {
        BorrowRequest req = sampleBooking();
        req.setStatus(RequestStatus.PENDING);
        req.setPickupOtp(null);
        req.setReturnOtp(null);
        req.setHandoverAt(null);
        req.setPickupPhotoUrl(null);
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        BorrowResponseDto first = service.updateRequestStatus(100L, RequestStatus.ACCEPTED, "lender@example.com");
        String firstOtp = req.getPickupOtp();
        assertEquals(RequestStatus.ACCEPTED, first.getStatus());
        assertNotNull(firstOtp);

        // Second rapid tap returns same ACCEPTED DTO without re-generating OTP or throwing
        BorrowResponseDto second = service.updateRequestStatus(100L, RequestStatus.ACCEPTED, "lender@example.com");
        assertEquals(RequestStatus.ACCEPTED, second.getStatus());
        assertEquals(firstOtp, req.getPickupOtp());

        // Cannot reject an already accepted request
        assertThrows(IllegalArgumentException.class,
                () -> service.updateRequestStatus(100L, RequestStatus.REJECTED, "lender@example.com"));
    }

    @Test
    void blocksEarlyPickupPinVerificationForFutureBooking() {
        BorrowRequest req = sampleBooking();
        req.setStatus(RequestStatus.ACCEPTED);
        req.setHandoverAt(null);
        req.setPickupOtp("123456");
        req.setStartDate(java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata")).plusDays(2));
        req.setEndDate(java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata")).plusDays(3));
        List<String> deletedUrls = new ArrayList<>();
        BorrowRequestService service = createService(req, deletedUrls);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> service.verifyPickupOtp(100L, "123456", null, null, "lender@example.com"));
        assertTrue(ex.getMessage().contains("unlocks on"));
        assertNull(req.getHandoverAt());
    }
}
