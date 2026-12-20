package com.shareit.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ReceiptVerificationDto {
    private String txnId;
    private boolean verified;
    private String itemTitle;
    private String itemCategory;
    private String locality;
    private String lenderName;
    private String borrowerName;
    private LocalDate startDate;
    private LocalDate endDate;
    private Integer totalDays;
    private Double dailyRate;
    private Double securityDeposit;
    private Double totalRentalFee;
    private Double refundAmount;
    private String paymentStatus;
    private LocalDateTime handoverAt;
    private LocalDateTime returnedAt;
    private Boolean hasPickupProof;
    private Boolean hasReturnProof;
    private Boolean isContactless;
}
