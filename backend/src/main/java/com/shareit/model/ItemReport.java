package com.shareit.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "item_reports",
    uniqueConstraints = {
        @UniqueConstraint(name = "uk_item_report_item_reporter", columnNames = {"item_id", "reporter_id"})
    },
    indexes = {
        @Index(name = "idx_item_report_item", columnList = "item_id"),
        @Index(name = "idx_item_report_reporter_created", columnList = "reporter_id, createdAt")
    }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ItemReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // Stored as plain ID (no hard FK) so audit record survives if the item is auto-removed.
    @Column(name = "item_id", nullable = false)
    private Long itemId;

    @Column(name = "item_title", nullable = false, length = 255)
    private String itemTitle;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reporter_id", nullable = false)
    @JsonIgnoreProperties({"hibernateLazyInitializer", "handler", "password"})
    private User reporter;

    @Column(nullable = false, length = 40)
    private String reason; // FAKE_OR_PRANK, WRONG_PHOTO, INAPPROPRIATE_18_PLUS, SPAM_OR_SCAM, OTHER

    @Column(length = 500)
    private String details;

    @Column(name = "ai_verdict", nullable = false, length = 30)
    private String aiVerdict; // KEPT_GENUINE, REMOVED_BY_AI, HIDDEN_BY_AI, FLAGGED_UNCERTAIN

    @Column(name = "ai_reason", length = 500)
    private String aiReason;

    @Column(name = "ai_confidence")
    private Double aiConfidence;

    @Column(updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        java.time.ZonedDateTime nowIst = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"));
        this.createdAt = nowIst.toLocalDateTime();
    }
}
