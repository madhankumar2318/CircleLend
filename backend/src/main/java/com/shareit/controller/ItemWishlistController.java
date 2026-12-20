package com.shareit.controller;

import com.shareit.dto.WishlistOfferDto;
import com.shareit.dto.WishlistOfferMessageDto;
import com.shareit.dto.WishlistRequestDto;
import com.shareit.dto.WishlistResponseDto;
import com.shareit.model.WishlistStatus;
import com.shareit.service.ItemWishlistService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping({"/api/wishlists", "/wishlists"})
@RequiredArgsConstructor
public class ItemWishlistController {

    private final ItemWishlistService wishlistService;

    @GetMapping
    public ResponseEntity<List<WishlistResponseDto>> getAllWishlists(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String location,
            @RequestParam(required = false) WishlistStatus status,
            @AuthenticationPrincipal UserDetails userDetails) {
        String viewerEmail = userDetails != null ? userDetails.getUsername() : null;
        return ResponseEntity.ok(wishlistService.getAllWishlists(category, search, location, status, viewerEmail));
    }

    @GetMapping("/{id}")
    public ResponseEntity<WishlistResponseDto> getWishlistById(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetails userDetails) {
        String viewerEmail = userDetails != null ? userDetails.getUsername() : null;
        return ResponseEntity.ok(wishlistService.getWishlistById(id, viewerEmail));
    }

    @GetMapping("/my-requests")
    public ResponseEntity<List<WishlistResponseDto>> getMyWishlists(
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(wishlistService.getMyWishlists(userDetails.getUsername()));
    }

    @PostMapping
    public ResponseEntity<WishlistResponseDto> createWishlist(
            @Valid @RequestBody WishlistRequestDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        return new ResponseEntity<>(wishlistService.createWishlist(dto, userDetails.getUsername()), HttpStatus.CREATED);
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<WishlistResponseDto> updateStatus(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal UserDetails userDetails) {
        String statusStr = payload.get("status");
        if (statusStr == null) {
            throw new IllegalArgumentException("Field 'status' is required");
        }
        WishlistStatus newStatus = WishlistStatus.valueOf(statusStr.toUpperCase());
        return ResponseEntity.ok(wishlistService.updateWishlistStatus(id, newStatus, userDetails.getUsername()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteWishlist(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetails userDetails) {
        wishlistService.deleteWishlist(id, userDetails.getUsername());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/offers")
    public ResponseEntity<WishlistOfferDto> addOffer(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload,
            @AuthenticationPrincipal UserDetails userDetails) {
        String message = payload != null && payload.get("message") != null ? String.valueOf(payload.get("message")) : null;
        Long linkedItemId = null;
        if (payload != null && payload.get("linkedItemId") != null) {
            linkedItemId = Long.valueOf(String.valueOf(payload.get("linkedItemId")));
        }
        return new ResponseEntity<>(
                wishlistService.addOffer(id, message, linkedItemId, userDetails.getUsername()),
                HttpStatus.CREATED);
    }

    @PatchMapping("/offers/{offerId}/link-item")
    public ResponseEntity<WishlistOfferDto> linkItemToOffer(
            @PathVariable Long offerId,
            @RequestBody Map<String, Object> payload,
            @AuthenticationPrincipal UserDetails userDetails) {
        if (payload == null || payload.get("itemId") == null) {
            throw new IllegalArgumentException("Field 'itemId' is required");
        }
        Long itemId = Long.valueOf(String.valueOf(payload.get("itemId")));
        return ResponseEntity.ok(wishlistService.linkItemToOffer(offerId, itemId, userDetails.getUsername()));
    }

    @PatchMapping("/offers/{offerId}/decline")
    public ResponseEntity<WishlistOfferDto> declineOffer(
            @PathVariable Long offerId,
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(wishlistService.declineOffer(offerId, userDetails.getUsername()));
    }

    @GetMapping("/offers/{offerId}/messages")
    public ResponseEntity<List<WishlistOfferMessageDto>> getOfferMessages(
            @PathVariable Long offerId,
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(wishlistService.getOfferMessages(offerId, userDetails.getUsername()));
    }

    @PostMapping("/offers/{offerId}/messages")
    public ResponseEntity<WishlistOfferMessageDto> sendOfferMessage(
            @PathVariable Long offerId,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal UserDetails userDetails) {
        String content = payload != null ? payload.get("content") : null;
        if (content == null || content.trim().isEmpty()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        return new ResponseEntity<>(
                wishlistService.addOfferMessage(offerId, content.trim(), userDetails.getUsername()),
                HttpStatus.CREATED
        );
    }

    @PutMapping("/offers/messages/{messageId}")
    public ResponseEntity<WishlistOfferMessageDto> editOfferMessage(
            @PathVariable Long messageId,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal UserDetails userDetails) {
        String content = payload != null ? payload.get("content") : null;
        if (content == null || content.trim().isEmpty()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        return ResponseEntity.ok(
                wishlistService.editOfferMessage(messageId, content.trim(), userDetails.getUsername())
        );
    }

    @DeleteMapping("/offers/messages/{messageId}")
    public ResponseEntity<com.shareit.dto.WishlistOfferMessageDto> deleteOfferMessage(
            @PathVariable Long messageId,
            @RequestParam(defaultValue = "EVERYONE") String scope,
            @AuthenticationPrincipal UserDetails userDetails) {
        com.shareit.dto.WishlistOfferMessageDto updated =
                wishlistService.deleteOfferMessage(messageId, scope, userDetails.getUsername());
        if (updated == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(updated);
    }
}
