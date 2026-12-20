package com.shareit.service;

import com.shareit.dto.ReceiptVerificationDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.RequestStatus;
import com.shareit.repository.BorrowRequestRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Generates and verifies HMAC-SHA256 receipt verification codes for completed Share-It returns.
 */
@Service
public class ReceiptVerificationService {

    private static final Pattern TXN_PATTERN = Pattern.compile("^SI-TXN-0*([1-9][0-9]*)$", Pattern.CASE_INSENSITIVE);
    private static final String INVALID_RECEIPT_MSG = "Official receipt not found or verification signature is invalid.";
    private static final int CODE_LENGTH = 16;

    private final BorrowRequestRepository borrowRequestRepository;
    private final String signingSecret;

    @Autowired
    public ReceiptVerificationService(
            BorrowRequestRepository borrowRequestRepository,
            @Value("${jwt.secret:}") String signingSecret) {
        this.borrowRequestRepository = borrowRequestRepository;
        this.signingSecret = signingSecret != null ? signingSecret : "";
    }

    public String formatTxnId(Long requestId) {
        if (requestId == null || requestId <= 0) {
            throw new IllegalArgumentException("Invalid request ID");
        }
        return String.format("SI-TXN-%06d", requestId);
    }

    public Optional<Long> parseRequestId(String txnRef) {
        if (txnRef == null) {
            return Optional.empty();
        }
        Matcher matcher = TXN_PATTERN.matcher(txnRef.trim());
        if (!matcher.matches()) {
            return Optional.empty();
        }
        try {
            long id = Long.parseLong(matcher.group(1));
            return id > 0 ? Optional.of(id) : Optional.empty();
        } catch (NumberFormatException ex) {
            return Optional.empty();
        }
    }

    public String generateVerifyCode(BorrowRequest request) {
        if (request == null
                || request.getId() == null
                || request.getStatus() != RequestStatus.RETURNED
                || signingSecret.isBlank()) {
            return null;
        }
        String payload = request.getId()
                + ":"
                + request.getStatus().name()
                + ":"
                + (request.getReturnedAt() != null ? request.getReturnedAt().toString() : "none");
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            byte[] keyBytes = ("shareit-receipt:" + signingSecret).getBytes(StandardCharsets.UTF_8);
            mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
            byte[] digest = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
            return encoded.substring(0, Math.min(CODE_LENGTH, encoded.length()));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Unable to compute receipt verification signature", ex);
        }
    }

    @Transactional(readOnly = true)
    public ReceiptVerificationDto verifyReceipt(String txnRef, String verifyCode) {
        Long requestId = parseRequestId(txnRef)
                .orElseThrow(() -> new IllegalArgumentException(INVALID_RECEIPT_MSG));

        if (verifyCode == null || verifyCode.trim().isEmpty()) {
            throw new IllegalArgumentException(INVALID_RECEIPT_MSG);
        }

        BorrowRequest request = borrowRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException(INVALID_RECEIPT_MSG));

        String expectedCode = generateVerifyCode(request);
        if (expectedCode == null || !MessageDigest.isEqual(
                expectedCode.getBytes(StandardCharsets.UTF_8),
                verifyCode.trim().getBytes(StandardCharsets.UTF_8))) {
            throw new IllegalArgumentException(INVALID_RECEIPT_MSG);
        }

        Item item = request.getItem();
        int totalDays = request.getTotalDays() != null && request.getTotalDays() > 0 ? request.getTotalDays() : 1;
        double dailyRate = request.getDailyRate() != null ? request.getDailyRate() : 0.0;
        double securityDeposit = request.getSecurityDeposit() != null ? request.getSecurityDeposit() : 0.0;
        double totalRentalFee = request.getTotalRentalFee() != null ? request.getTotalRentalFee() : dailyRate * totalDays;
        double refundAmount = request.getRefundAmount() != null
                ? request.getRefundAmount()
                : Math.max(0.0, securityDeposit - totalRentalFee);

        return ReceiptVerificationDto.builder()
                .txnId(formatTxnId(request.getId()))
                .verified(true)
                .itemTitle(item != null ? item.getTitle() : "Community Item")
                .itemCategory(item != null ? item.getCategory() : null)
                .locality(formatPublicLocality(item))
                .lenderName(item != null && item.getOwner() != null ? item.getOwner().getFullName() : "Verified Lender")
                .borrowerName(request.getBorrower() != null ? request.getBorrower().getFullName() : "Verified Borrower")
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .totalDays(totalDays)
                .dailyRate(dailyRate)
                .securityDeposit(securityDeposit)
                .totalRentalFee(totalRentalFee)
                .refundAmount(refundAmount)
                .paymentStatus(request.getPaymentStatus())
                .handoverAt(request.getHandoverAt())
                .returnedAt(request.getReturnedAt())
                .hasPickupProof(hasText(request.getPickupPhotoUrl()))
                .hasReturnProof(hasText(request.getReturnPhotoUrl()))
                .isContactless(Boolean.TRUE.equals(request.getIsContactless()))
                .build();
    }

    private String formatPublicLocality(Item item) {
        if (item == null) {
            return "Verified Local Handover";
        }
        String joined = Stream.of(item.getTown(), item.getDistrict(), item.getState())
                .filter(ReceiptVerificationService::hasText)
                .map(String::trim)
                .distinct()
                .collect(Collectors.joining(", "));
        return !joined.isEmpty() ? joined : "Verified Local Handover";
    }

    private static boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }
}
