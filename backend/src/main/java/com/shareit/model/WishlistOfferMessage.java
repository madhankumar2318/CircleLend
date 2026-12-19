package com.shareit.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "wishlist_offer_messages")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WishlistOfferMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "offer_id", nullable = false)
    @JsonIgnoreProperties({"hibernateLazyInitializer", "handler"})
    private WishlistOffer offer;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_id", nullable = false)
    @JsonIgnoreProperties({"hibernateLazyInitializer", "handler", "password"})
    private User sender;

    @NotBlank
    @Column(nullable = false, length = 2000)
    private String content;

    @Builder.Default
    @Column(nullable = false)
    private boolean edited = false;

    private LocalDateTime editedAt;

    @Builder.Default
    @Column(nullable = false)
    private boolean deletedForEveryone = false;

    private LocalDateTime deletedAt;

    @Builder.Default
    @Column(nullable = false)
    private boolean deletedBySender = false;

    @Builder.Default
    @Column(nullable = false)
    private boolean deletedByRecipient = false;

    private Long sentEpochMs;

    @CreationTimestamp
    @Column(updatable = false)
    private LocalDateTime createdAt;
}
