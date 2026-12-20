package com.shareit;

import com.shareit.dto.ReceiptVerificationDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.RequestStatus;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.service.ReceiptVerificationService;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class ReceiptVerificationServiceTest {

    private static final String TEST_SECRET = "shareit-test-hmac-secret-at-least-32-bytes";

    private BorrowRequest returnedRequest() {
        User owner = User.builder()
                .id(1L)
                .fullName("Madhan")
                .email("private-owner@example.com")
                .phone("9876543210")
                .build();
        User borrower = User.builder()
                .id(2L)
                .fullName("Madhan Kumar S")
                .email("private-borrower@example.com")
                .phone("9123456780")
                .build();
        Item item = Item.builder()
                .id(5L)
                .title("Ladder")
                .category("Home & Kitchen")
                .location("45/2, Salem main road, Old bus stand, Musiri, Tiruchirappalli, Tamil Nadu, (621211)")
                .town("Musiri")
                .district("Tiruchirappalli")
                .state("Tamil Nadu")
                .owner(owner)
                .build();
        return BorrowRequest.builder()
                .id(6L)
                .item(item)
                .borrower(borrower)
                .startDate(LocalDate.of(2026, 12, 10))
                .endDate(LocalDate.of(2026, 12, 13))
                .totalDays(4)
                .dailyRate(50.0)
                .securityDeposit(300.0)
                .totalRentalFee(200.0)
                .refundAmount(100.0)
                .paymentStatus("REFUND_SETTLED")
                .handoverAt(LocalDateTime.of(2026, 12, 10, 10, 15))
                .returnedAt(LocalDateTime.of(2026, 12, 13, 17, 30))
                .pickupPhotoUrl("https://res.cloudinary.com/demo/pickup.jpg")
                .returnPhotoUrl("https://res.cloudinary.com/demo/return.jpg")
                .status(RequestStatus.RETURNED)
                .build();
    }

    private BorrowRequestRepository repoReturning(BorrowRequest target) {
        return (BorrowRequestRepository) Proxy.newProxyInstance(
                BorrowRequestRepository.class.getClassLoader(),
                new Class<?>[]{BorrowRequestRepository.class},
                (proxy, method, args) -> {
                    if ("findById".equals(method.getName()) && args != null && args.length == 1) {
                        Long reqId = (Long) args[0];
                        if (target != null && reqId != null && reqId.equals(target.getId())) {
                            return Optional.of(target);
                        }
                        return Optional.empty();
                    }
                    return null;
                }
        );
    }

    @Test
    void verifiesReturnedReceiptWithValidSignatureAndMasksStreetAddress() {
        BorrowRequest req = returnedRequest();
        ReceiptVerificationService service = new ReceiptVerificationService(repoReturning(req), TEST_SECRET);

        String code = service.generateVerifyCode(req);
        assertNotNull(code);
        assertEquals(16, code.length());

        ReceiptVerificationDto dto = service.verifyReceipt("SI-TXN-000006", code);
        assertTrue(dto.isVerified());
        assertEquals("SI-TXN-000006", dto.getTxnId());
        assertEquals("Ladder", dto.getItemTitle());
        assertEquals("Home & Kitchen", dto.getItemCategory());
        assertEquals("Musiri, Tiruchirappalli, Tamil Nadu", dto.getLocality());
        assertFalse(dto.getLocality().contains("45/2"));
        assertFalse(dto.getLocality().contains("Salem main road"));
        assertEquals("Madhan", dto.getLenderName());
        assertEquals("Madhan Kumar S", dto.getBorrowerName());
        assertEquals(300.0, dto.getSecurityDeposit());
        assertEquals(200.0, dto.getTotalRentalFee());
        assertEquals(100.0, dto.getRefundAmount());
        assertTrue(dto.getHasPickupProof());
        assertTrue(dto.getHasReturnProof());
    }

    @Test
    void rejectsNonReturnedBookingAndInvalidOrTamperedSignatures() {
        BorrowRequest accepted = returnedRequest();
        accepted.setStatus(RequestStatus.ACCEPTED);
        accepted.setReturnedAt(null);
        ReceiptVerificationService acceptedService = new ReceiptVerificationService(repoReturning(accepted), TEST_SECRET);

        assertNull(acceptedService.generateVerifyCode(accepted));
        assertThrows(IllegalArgumentException.class, () -> acceptedService.verifyReceipt("SI-TXN-000006", "anything"));

        BorrowRequest returned = returnedRequest();
        ReceiptVerificationService service = new ReceiptVerificationService(repoReturning(returned), TEST_SECRET);
        String validCode = service.generateVerifyCode(returned);

        assertThrows(IllegalArgumentException.class, () -> service.verifyReceipt("SI-TXN-000006", null));
        assertThrows(IllegalArgumentException.class, () -> service.verifyReceipt("SI-TXN-000006", "tamperedcode1234"));
        assertThrows(IllegalArgumentException.class, () -> service.verifyReceipt("SI-TXN-000007", validCode));
        assertThrows(IllegalArgumentException.class, () -> service.verifyReceipt("INVALID-REF", validCode));
    }
}
