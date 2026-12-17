package com.shareit.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "items",
    indexes = {
        @Index(name = "idx_item_status", columnList = "status"),
        @Index(name = "idx_item_category", columnList = "category"),
        @Index(name = "idx_item_owner", columnList = "owner_id"),
        @Index(name = "idx_item_created_at", columnList = "createdAt"),
        @Index(name = "idx_item_district", columnList = "district"),
        @Index(name = "idx_item_pincode", columnList = "pincode"),
        @Index(name = "idx_item_town", columnList = "town")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Item {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(nullable = false)
    private String title;

    @Column(length = 2000)
    private String description;

    @NotBlank
    @Column(nullable = false)
    private String category; // e.g., Electronics, Tools, Books, Outdoors, Party & Events

    private String imageUrl;

    private String location;

    @Column(length = 6)
    private String pincode;

    @Column(length = 120)
    private String state;

    @Column(length = 120)
    private String district;

    @Column(length = 120)
    private String town;

    private Double latitude;
    private Double longitude;

    @Builder.Default
    private Double dailyRate = 0.0; // ₹ per day (0.0 = Free)

    @Builder.Default
    private Double securityDeposit = 0.0; // ₹ upfront advance caution deposit (0.0 = None)

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private ItemStatus status = ItemStatus.AVAILABLE;

    // The user who owns/listed this item
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id", nullable = false)
    @JsonIgnoreProperties({"hibernateLazyInitializer", "handler", "password"})
    private User owner;

    @Column(updatable = false)
    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        java.time.ZonedDateTime nowIst = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"));
        this.createdAt = nowIst.toLocalDateTime();
        this.updatedAt = nowIst.toLocalDateTime();
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata")).toLocalDateTime();
    }
}
