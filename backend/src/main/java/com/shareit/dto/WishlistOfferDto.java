package com.shareit.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WishlistOfferDto {
    private Long id;
    private Long wishlistId;
    private Long lenderId;
    private String lenderName;
    private String lenderPhone;
    private String lenderAvatarUrl;
    private String message;
    private String status;
    private Long linkedItemId;
    private String linkedItemTitle;
    private String linkedItemImageUrl;
    private String linkedItemCategory;
    private Double linkedItemDailyRate;
    private Double linkedItemDeposit;
    private UserTrustDto lenderTrust;
    private LocalDateTime createdAt;
}
