package com.shareit.service;

import com.shareit.dto.UserTrustDto;
import com.shareit.dto.WishlistOfferDto;
import com.shareit.dto.WishlistOfferMessageDto;
import com.shareit.dto.WishlistRequestDto;
import com.shareit.dto.WishlistResponseDto;
import com.shareit.model.Item;
import com.shareit.model.ItemStatus;
import com.shareit.model.ItemWishlist;
import com.shareit.model.User;
import com.shareit.model.WishlistOffer;
import com.shareit.model.WishlistOfferMessage;
import com.shareit.model.WishlistStatus;
import com.shareit.repository.ItemRepository;
import com.shareit.repository.ItemWishlistRepository;
import com.shareit.repository.UserRepository;
import com.shareit.repository.WishlistOfferMessageRepository;
import com.shareit.repository.WishlistOfferRepository;
import com.shareit.security.HtmlSanitizer;
import com.shareit.util.ChatModerationHelper;
import com.shareit.util.ImageUrlNormalizer;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class ItemWishlistService {

    private final ItemWishlistRepository wishlistRepository;
    private final WishlistOfferRepository offerRepository;
    private final WishlistOfferMessageRepository offerMessageRepository;
    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final ContentModerationService contentModerationService;
    private final UserTrustService userTrustService;

    @Transactional
    public WishlistResponseDto createWishlist(WishlistRequestDto dto, String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        String cleanTitle = HtmlSanitizer.sanitize(dto.getTitle());
        String cleanDesc = HtmlSanitizer.sanitize(dto.getDescription());
        if (cleanDesc == null || cleanDesc.trim().length() < 10) {
            throw new IllegalArgumentException("Details & duration are required (at least 10 characters) so neighbors know why and how long you need the item.");
        }
        cleanDesc = cleanDesc.trim();
        ChatModerationHelper.validateSafeMessage(cleanTitle, contentModerationService);
        ChatModerationHelper.validateSafeMessage(cleanDesc, contentModerationService);

        String rawLocation = dto.getLocation() != null && !dto.getLocation().trim().isEmpty()
                ? HtmlSanitizer.sanitize(dto.getLocation())
                : "Local Community";
        com.shareit.util.LocationQueryHelper.ParsedLocation parsed =
                com.shareit.util.LocationQueryHelper.parseLegacyLocation(rawLocation);

        String pincode = firstNonNull(
                com.shareit.util.LocationQueryHelper.normalizePincode(dto.getPincode()),
                parsed.pincode());
        String state = firstNonNull(
                com.shareit.util.LocationQueryHelper.normalizePart(HtmlSanitizer.sanitize(dto.getState())),
                parsed.state());
        String district = firstNonNull(
                com.shareit.util.LocationQueryHelper.normalizeDistrict(HtmlSanitizer.sanitize(dto.getDistrict())),
                parsed.district());
        String town = firstNonNull(
                com.shareit.util.LocationQueryHelper.normalizePart(HtmlSanitizer.sanitize(dto.getTown())),
                parsed.town());

        ItemWishlist wishlist = ItemWishlist.builder()
                .title(cleanTitle)
                .description(cleanDesc)
                .category(HtmlSanitizer.sanitize(dto.getCategory()))
                .urgency(dto.getUrgency() != null && !dto.getUrgency().trim().isEmpty() ? HtmlSanitizer.sanitize(dto.getUrgency()) : "Flexible")
                .location(rawLocation)
                .pincode(pincode)
                .state(state)
                .district(district)
                .town(town)
                .status(WishlistStatus.OPEN)
                .user(user)
                .build();

        ItemWishlist saved = wishlistRepository.save(wishlist);
        return mapToDto(saved, user);
    }

    @Transactional(readOnly = true)
    public List<WishlistResponseDto> getAllWishlists(String category, String search, String location, WishlistStatus status) {
        return getAllWishlists(category, search, location, status, null);
    }

    @Transactional(readOnly = true)
    public List<WishlistResponseDto> getAllWishlists(
            String category, String search, String location, WishlistStatus status, String viewerEmail) {
        String cleanCategory = (category != null && !category.trim().isEmpty() && !category.equalsIgnoreCase("All")) ? category.trim() : null;
        String cleanSearch = (search != null && !search.trim().isEmpty()) ? search.trim() : null;
        String cleanLocation = (location != null && !location.trim().isEmpty() && !location.equalsIgnoreCase("All") && !location.equalsIgnoreCase("All India")) ? location.trim() : null;
        WishlistStatus effectiveStatus = status != null ? status : WishlistStatus.OPEN;
        User viewer = resolveViewer(viewerEmail);

        Specification<ItemWishlist> spec = (root, query, cb) -> {
            List<jakarta.persistence.criteria.Predicate> predicates = new ArrayList<>();

            if (cleanCategory != null) {
                predicates.add(cb.equal(cb.lower(root.get("category")), cleanCategory.toLowerCase()));
            }

            if (cleanSearch != null) {
                String pattern = "%" + cleanSearch.toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("title")), pattern),
                        cb.like(cb.lower(root.get("description")), pattern)
                ));
            }

            if (cleanLocation != null) {
                if (com.shareit.util.LocationQueryHelper.isExactPincode(cleanLocation)) {
                    String exactPin = cleanLocation.trim();
                    jakarta.persistence.criteria.Predicate missingPin = cb.or(
                            cb.isNull(root.get("pincode")),
                            cb.equal(root.get("pincode"), "")
                    );
                    predicates.add(cb.or(
                            cb.equal(root.get("pincode"), exactPin),
                            cb.and(missingPin, cb.like(cb.lower(root.get("location")), "%" + exactPin + "%"))
                    ));
                } else {
                    List<String> locationTerms = com.shareit.util.LocationQueryHelper.expandSearchTerms(cleanLocation);
                    if (!locationTerms.isEmpty()) {
                        jakarta.persistence.criteria.Predicate missingDistrict = cb.or(
                                cb.isNull(root.get("district")),
                                cb.equal(root.get("district"), "")
                        );
                        List<jakarta.persistence.criteria.Predicate> locPredicates = new ArrayList<>();
                        for (String term : locationTerms) {
                            locPredicates.add(cb.equal(cb.lower(root.get("district")), term));
                            locPredicates.add(cb.equal(cb.lower(root.get("town")), term));
                            locPredicates.add(cb.and(missingDistrict, cb.like(cb.lower(root.get("location")), "%" + term + "%")));
                        }
                        predicates.add(cb.or(locPredicates.toArray(new jakarta.persistence.criteria.Predicate[0])));
                    }
                }
            }

            predicates.add(cb.equal(root.get("status"), effectiveStatus));

            // Order by created date descending
            query.orderBy(cb.desc(root.get("createdAt")));

            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };

        return wishlistRepository.findAll(spec)
                .stream()
                .map(w -> mapToDto(w, viewer))
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public WishlistResponseDto getWishlistById(Long id) {
        return getWishlistById(id, null);
    }

    @Transactional(readOnly = true)
    public WishlistResponseDto getWishlistById(Long id, String viewerEmail) {
        ItemWishlist wishlist = wishlistRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Wishlist request not found with id: " + id));
        return mapToDto(wishlist, resolveViewer(viewerEmail));
    }

    @Transactional(readOnly = true)
    public List<WishlistResponseDto> getMyWishlists(String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        return wishlistRepository.findByUserIdOrderByCreatedAtDesc(user.getId())
                .stream()
                .map(w -> mapToDto(w, user))
                .collect(Collectors.toList());
    }

    @Transactional
    public WishlistResponseDto updateWishlistStatus(Long id, WishlistStatus newStatus, String userEmail) {
        ItemWishlist wishlist = wishlistRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Wishlist request not found with id: " + id));

        if (!wishlist.getUser().getEmail().equalsIgnoreCase(userEmail)) {
            throw new AccessDeniedException("Only the author can update this wishlist status");
        }

        if (newStatus == WishlistStatus.FULFILLED) {
            long activeOffers = (wishlist.getOffers() == null ? 0 : wishlist.getOffers().stream()
                    .filter(o -> !"DECLINED".equalsIgnoreCase(o.getStatus()))
                    .count());
            if (activeOffers == 0) {
                throw new IllegalArgumentException("Cannot mark a request as fulfilled before a neighbor has offered to help. Close or delete it instead.");
            }
        }

        wishlist.setStatus(newStatus);
        ItemWishlist updated = wishlistRepository.save(wishlist);
        return mapToDto(updated, wishlist.getUser());
    }

    @Transactional
    public void deleteWishlist(Long id, String userEmail) {
        ItemWishlist wishlist = wishlistRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Wishlist request not found with id: " + id));

        if (!wishlist.getUser().getEmail().equalsIgnoreCase(userEmail)) {
            throw new AccessDeniedException("Only the author can delete this wishlist request");
        }

        // Remove offer chat messages first so PostgreSQL FK constraints on wishlist_offers never block deletion
        offerMessageRepository.deleteAllByWishlistId(id);
        wishlistRepository.delete(wishlist);
    }

    @Transactional
    public WishlistOfferDto addOffer(Long wishlistId, String message, String lenderEmail) {
        return addOffer(wishlistId, message, null, lenderEmail);
    }

    @Transactional
    public WishlistOfferDto addOffer(Long wishlistId, String message, Long linkedItemId, String lenderEmail) {
        ItemWishlist wishlist = wishlistRepository.findById(wishlistId)
                .orElseThrow(() -> new IllegalArgumentException("Wishlist request not found with id: " + wishlistId));

        User lender = userRepository.findByEmail(lenderEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + lenderEmail));

        if (wishlist.getStatus() != WishlistStatus.OPEN) {
            throw new IllegalArgumentException("This wishlist request has already been fulfilled or closed.");
        }

        if (wishlist.getUser().getId().equals(lender.getId())) {
            throw new IllegalArgumentException("You cannot offer to lend your own requested item!");
        }

        Optional<WishlistOffer> existingOpt = offerRepository.findByWishlistIdAndLenderId(wishlistId, lender.getId());
        if (existingOpt.isPresent()) {
            WishlistOffer existing = existingOpt.get();
            if ("DECLINED".equalsIgnoreCase(existing.getStatus())) {
                throw new IllegalArgumentException("The requester declined your previous offer for this wishlist item.");
            }
            if (linkedItemId != null && !linkedItemId.equals(existing.getLinkedItemId())) {
                Item ownedItem = validateOwnedItem(linkedItemId, lender, wishlist);
                existing.setLinkedItemId(ownedItem.getId());
                offerRepository.save(existing);
            }
            return mapOfferToDto(existing, true);
        }

        if (linkedItemId == null) {
            throw new IllegalArgumentException(
                    "Please link a real CircleLend listing in \"" + wishlist.getCategory() + "\" before sending an offer.");
        }

        Item linkedItem = validateOwnedItem(linkedItemId, lender, wishlist);

        if (message != null && message.trim().length() > 1000) {
            throw new IllegalArgumentException("Offer message cannot exceed 1000 characters");
        }

        String sanitizedOfferMessage = (message != null && !message.isBlank())
                ? HtmlSanitizer.sanitize(message)
                : (linkedItem != null
                        ? "I have \"" + linkedItem.getTitle() + "\" listed and ready to lend safely via CircleLend!"
                        : "I have this item available and can lend it to you!");
        ChatModerationHelper.validateSafeMessage(sanitizedOfferMessage, contentModerationService);

        WishlistOffer offer = WishlistOffer.builder()
                .wishlist(wishlist)
                .lender(lender)
                .message(sanitizedOfferMessage)
                .status("ACTIVE")
                .linkedItemId(linkedItem != null ? linkedItem.getId() : null)
                .build();

        WishlistOffer saved = offerRepository.save(offer);

        // Record initial offer message in the in-app chat thread
        WishlistOfferMessage initialMessage = WishlistOfferMessage.builder()
                .offer(saved)
                .sender(lender)
                .content(saved.getMessage())
                .edited(false)
                .deletedForEveryone(false)
                .deletedBySender(false)
                .deletedByRecipient(false)
                .sentEpochMs(System.currentTimeMillis())
                .build();
        offerMessageRepository.save(initialMessage);

        // Notify wishlist requester about the new offer
        notificationService.sendNotification(
                wishlist.getUser(),
                "🙋 New Offer for Your Wishlist!",
                lender.getFullName() + " offered to lend"
                        + (linkedItem != null ? " \"" + linkedItem.getTitle() + "\"" : " an item")
                        + " for your request \"" + wishlist.getTitle() + "\"!",
                "WISHLIST_OFFER",
                "/wishlist?chatOfferId=" + saved.getId()
        );

        return mapOfferToDto(saved, true);
    }

    @Transactional
    public WishlistOfferDto linkItemToOffer(Long offerId, Long itemId, String userEmail) {
        WishlistOffer offer = offerRepository.findById(offerId)
                .orElseThrow(() -> new IllegalArgumentException("Offer not found: " + offerId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        if (!offer.getLender().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("Only the neighbor who offered can link their listed item.");
        }
        if (offer.getWishlist().getStatus() != WishlistStatus.OPEN) {
            throw new IllegalArgumentException("This wishlist request is already closed.");
        }
        if ("DECLINED".equalsIgnoreCase(offer.getStatus())) {
            throw new IllegalArgumentException("Cannot link an item to a declined offer.");
        }

        Item ownedItem = validateOwnedItem(itemId, currentUser, offer.getWishlist());
        offer.setLinkedItemId(ownedItem.getId());
        WishlistOffer saved = offerRepository.save(offer);

        WishlistOfferMessage linkMsg = WishlistOfferMessage.builder()
                .offer(saved)
                .sender(currentUser)
                .content("Linked CircleLend listing \"" + ownedItem.getTitle() + "\" for protected booking (PIN, QR & Deposit).")
                .edited(false)
                .deletedForEveryone(false)
                .deletedBySender(false)
                .deletedByRecipient(false)
                .sentEpochMs(System.currentTimeMillis())
                .build();
        offerMessageRepository.save(linkMsg);

        notificationService.sendNotification(
                offer.getWishlist().getUser(),
                "🔗 Protected Listing Linked!",
                currentUser.getFullName() + " linked \"" + ownedItem.getTitle() + "\" to your wishlist chat so you can book safely.",
                "WISHLIST_CHAT",
                "/wishlist?chatOfferId=" + offerId
        );

        return mapOfferToDto(saved, true);
    }

    @Transactional
    public WishlistOfferDto declineOffer(Long offerId, String userEmail) {
        WishlistOffer offer = offerRepository.findById(offerId)
                .orElseThrow(() -> new IllegalArgumentException("Offer not found: " + offerId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        if (!offer.getWishlist().getUser().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("Only the wishlist requester can decline offers.");
        }

        offer.setStatus("DECLINED");
        WishlistOffer saved = offerRepository.save(offer);
        return mapOfferToDto(saved, true);
    }

    @Transactional
    public void markFulfilledForLinkedItemBooking(Long itemId, Long borrowerId) {
        if (itemId == null || borrowerId == null) {
            return;
        }
        List<WishlistOffer> matchingOffers = offerRepository.findByLinkedItemIdAndWishlistStatus(itemId, WishlistStatus.OPEN);
        for (WishlistOffer offer : matchingOffers) {
            if (!"DECLINED".equalsIgnoreCase(offer.getStatus())
                    && offer.getWishlist() != null
                    && offer.getWishlist().getUser().getId().equals(borrowerId)) {
                offer.getWishlist().setStatus(WishlistStatus.FULFILLED);
                wishlistRepository.save(offer.getWishlist());
            }
        }
    }

    @Transactional
    public WishlistOfferMessageDto addOfferMessage(Long offerId, String content, String userEmail) {
        WishlistOffer offer = offerRepository.findById(offerId)
                .orElseThrow(() -> new IllegalArgumentException("Offer not found: " + offerId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        Long requesterId = offer.getWishlist().getUser().getId();
        Long lenderId = offer.getLender().getId();
        Long currentUserId = currentUser.getId();

        // Privacy & Access Control: Only the requester and this lender can exchange messages
        if (!currentUserId.equals(requesterId) && !currentUserId.equals(lenderId)) {
            throw new AccessDeniedException("You are not part of this wishlist conversation");
        }
        if ("DECLINED".equalsIgnoreCase(offer.getStatus())) {
            throw new IllegalArgumentException("This offer was declined by the requester and can no longer receive messages.");
        }
        if (offer.getWishlist().getStatus() != WishlistStatus.OPEN) {
            throw new IllegalArgumentException("This wishlist request is already fulfilled/closed.");
        }

        String sanitized = content != null ? HtmlSanitizer.sanitize(content.trim()) : null;
        if (sanitized == null || sanitized.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        if (sanitized.length() > 2000) {
            throw new IllegalArgumentException("Message content cannot exceed 2000 characters");
        }
        ChatModerationHelper.validateSafeMessage(sanitized, contentModerationService);

        WishlistOfferMessage message = WishlistOfferMessage.builder()
                .offer(offer)
                .sender(currentUser)
                .content(sanitized)
                .edited(false)
                .deletedForEveryone(false)
                .deletedBySender(false)
                .deletedByRecipient(false)
                .sentEpochMs(System.currentTimeMillis())
                .build();
        WishlistOfferMessage saved = offerMessageRepository.save(message);

        // Notify other party
        boolean isRequester = currentUserId.equals(requesterId);
        User recipient = isRequester ? offer.getLender() : offer.getWishlist().getUser();
        String notificationTitle = isRequester ? "💬 Reply from Requester!" : "💬 New message for your wishlist request!";
        String snippet = content.trim().length() > 60 ? content.trim().substring(0, 57) + "..." : content.trim();
        notificationService.sendNotification(
                recipient,
                notificationTitle,
                currentUser.getFullName() + ": \"" + snippet + "\"",
                "WISHLIST_CHAT",
                "/wishlist?chatOfferId=" + offerId
        );

        return mapOfferMessageToDto(saved);
    }

    @Transactional(readOnly = true)
    public List<WishlistOfferMessageDto> getOfferMessages(Long offerId, String userEmail) {
        WishlistOffer offer = offerRepository.findById(offerId)
                .orElseThrow(() -> new IllegalArgumentException("Offer not found: " + offerId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        Long requesterId = offer.getWishlist().getUser().getId();
        Long lenderId = offer.getLender().getId();
        Long currentUserId = currentUser.getId();

        if (!currentUserId.equals(requesterId) && !currentUserId.equals(lenderId)) {
            throw new AccessDeniedException("You are not part of this wishlist conversation");
        }

        return offerMessageRepository.findByOfferIdOrderByCreatedAtAsc(offerId)
                .stream()
                .filter(m -> {
                    boolean isSender = m.getSender().getId().equals(currentUserId);
                    return isSender ? !m.isDeletedBySender() : !m.isDeletedByRecipient();
                })
                .map(this::mapOfferMessageToDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public WishlistOfferMessageDto editOfferMessage(Long messageId, String content, String userEmail) {
        WishlistOfferMessage message = offerMessageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found with id: " + messageId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        if (!message.getSender().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("You can only edit your own messages");
        }
        if (message.isDeletedForEveryone()) {
            throw new IllegalArgumentException("Deleted messages cannot be edited.");
        }

        long nowEpochMs = System.currentTimeMillis();
        if (!ChatModerationHelper.isWithinActionWindow(message.getSentEpochMs(), message.getCreatedAt(), nowEpochMs)) {
            throw new IllegalArgumentException("Messages can only be edited within 15 minutes of sending.");
        }

        String sanitized = content != null ? HtmlSanitizer.sanitize(content.trim()) : null;
        if (sanitized == null || sanitized.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        if (sanitized.length() > 2000) {
            throw new IllegalArgumentException("Message content cannot exceed 2000 characters");
        }
        ChatModerationHelper.validateSafeMessage(sanitized, contentModerationService);

        message.setContent(sanitized);
        message.setEdited(true);
        message.setEditedAt(java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata")).toLocalDateTime());

        WishlistOfferMessage saved = offerMessageRepository.save(message);
        return mapOfferMessageToDto(saved);
    }

    @Transactional
    public WishlistOfferMessageDto deleteOfferMessage(Long messageId, String userEmail) {
        return deleteOfferMessage(messageId, "EVERYONE", userEmail);
    }

    @Transactional
    public WishlistOfferMessageDto deleteOfferMessage(Long messageId, String scope, String userEmail) {
        WishlistOfferMessage message = offerMessageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found with id: " + messageId));
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        WishlistOffer offer = message.getOffer();
        Long requesterId = offer.getWishlist().getUser().getId();
        Long lenderId = offer.getLender().getId();
        Long currentUserId = currentUser.getId();
        if (!currentUserId.equals(requesterId) && !currentUserId.equals(lenderId)) {
            throw new AccessDeniedException("You are not part of this wishlist conversation");
        }

        String normalizedScope = ChatModerationHelper.normalizeDeleteScope(scope);
        boolean isSender = message.getSender().getId().equals(currentUserId);
        if (!isSender) {
            throw new AccessDeniedException("You can only delete your own messages");
        }

        if ("ME".equals(normalizedScope)) {
            message.setDeletedBySender(true);
            offerMessageRepository.save(message);
            return null;
        }
        if (message.isDeletedForEveryone()) {
            return mapOfferMessageToDto(message);
        }

        long nowEpochMs = System.currentTimeMillis();
        if (!ChatModerationHelper.isWithinActionWindow(message.getSentEpochMs(), message.getCreatedAt(), nowEpochMs)) {
            throw new IllegalArgumentException("Messages can only be deleted for everyone within 15 minutes of sending.");
        }

        message.setDeletedForEveryone(true);
        message.setDeletedAt(java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata")).toLocalDateTime());
        message.setContent(ChatModerationHelper.DELETED_FOR_EVERYONE_PLACEHOLDER);
        message.setEdited(false);
        message.setEditedAt(null);

        WishlistOfferMessage saved = offerMessageRepository.save(message);
        return mapOfferMessageToDto(saved);
    }

    public WishlistResponseDto mapToDto(ItemWishlist w) {
        return mapToDto(w, null);
    }

    public WishlistResponseDto mapToDto(ItemWishlist w, User viewer) {
        boolean isAuthor = viewer != null && w.getUser() != null && w.getUser().getId().equals(viewer.getId());
        List<WishlistOffer> allOffers = w.getOffers() != null ? w.getOffers() : List.of();

        int activeCount = (int) allOffers.stream()
                .filter(o -> !"DECLINED".equalsIgnoreCase(o.getStatus()))
                .count();

        // Privacy Guard: Only the wish author sees all ACTIVE offers; helpers see only their own offer
        List<WishlistOfferDto> visibleOffers = isAuthor
                ? allOffers.stream()
                        .filter(o -> !"DECLINED".equalsIgnoreCase(o.getStatus()))
                        .map(o -> mapOfferToDto(o, true))
                        .collect(Collectors.toList())
                : List.of();

        WishlistOfferDto myOffer = (viewer != null && !isAuthor)
                ? allOffers.stream()
                        .filter(o -> o.getLender() != null && o.getLender().getId().equals(viewer.getId()))
                        .findFirst()
                        .map(o -> mapOfferToDto(o, true))
                        .orElse(null)
                : null;

        return WishlistResponseDto.builder()
                .id(w.getId())
                .title(w.getTitle())
                .description(w.getDescription())
                .category(w.getCategory())
                .urgency(w.getUrgency())
                .location(formatPublicArea(w))
                .pincode(null) // Protected: Do not expose raw pincode/street landmark publicly on feed
                .state(w.getState())
                .district(w.getDistrict())
                .town(w.getTown())
                .status(w.getStatus())
                .userId(w.getUser().getId())
                .userName(w.getUser().getFullName())
                .userEmail(null) // Protected: Never expose requester email in public feed
                .userPhone(null) // Protected: Never expose requester phone number in public feed
                .userAvatarUrl(ImageUrlNormalizer.normalize(w.getUser().getAvatarUrl()))
                .offersCount(activeCount)
                .offers(visibleOffers)
                .myOffer(myOffer)
                .createdAt(w.getCreatedAt())
                .updatedAt(w.getUpdatedAt())
                .build();
    }

    private User resolveViewer(String viewerEmail) {
        if (viewerEmail == null || viewerEmail.isBlank()) {
            return null;
        }
        return userRepository.findByEmail(viewerEmail).orElse(null);
    }

    private Item validateOwnedItem(Long itemId, User expectedOwner, ItemWishlist wishlist) {
        Item item = itemRepository.findById(itemId)
                .orElseThrow(() -> new IllegalArgumentException("Linked item not found with id: " + itemId));
        if (!item.getOwner().getId().equals(expectedOwner.getId())) {
            throw new AccessDeniedException("You can only link your own listed CircleLend items.");
        }
        if (item.getStatus() == ItemStatus.UNAVAILABLE) {
            throw new IllegalArgumentException("Linked item is currently marked as unavailable.");
        }
        if (wishlist != null && wishlist.getCategory() != null && item.getCategory() != null
                && !wishlist.getCategory().trim().equalsIgnoreCase(item.getCategory().trim())) {
            throw new IllegalArgumentException(
                    "Item category (" + item.getCategory() + ") must match the request category (" + wishlist.getCategory() + ").");
        }
        return item;
    }

    private String formatPublicArea(ItemWishlist w) {
        String area = Stream.of(w.getTown(), w.getDistrict(), w.getState())
                .filter(s -> s != null && !s.trim().isEmpty())
                .map(String::trim)
                .distinct()
                .collect(Collectors.joining(", "));
        return !area.isEmpty() ? area : "Local Community";
    }

    private String firstNonNull(String primary, String fallback) {
        return primary != null ? primary : fallback;
    }

    public WishlistOfferDto mapOfferToDto(WishlistOffer o) {
        return mapOfferToDto(o, true);
    }

    public WishlistOfferDto mapOfferToDto(WishlistOffer o, boolean includePrivateDetails) {
        Item linkedItem = (includePrivateDetails && o.getLinkedItemId() != null)
                ? itemRepository.findById(o.getLinkedItemId()).orElse(null)
                : null;
        UserTrustDto trust = (includePrivateDetails && o.getLender() != null)
                ? userTrustService.getTrustScore(o.getLender().getId())
                : null;

        return WishlistOfferDto.builder()
                .id(o.getId())
                .wishlistId(o.getWishlist().getId())
                .lenderId(o.getLender().getId())
                .lenderName(o.getLender().getFullName())
                .lenderPhone(null) // Protected: Never expose lender phone number
                .lenderAvatarUrl(ImageUrlNormalizer.normalize(o.getLender().getAvatarUrl()))
                .message(ChatModerationHelper.maskLegacyProfanity(o.getMessage()))
                .status(o.getStatus() != null ? o.getStatus() : "ACTIVE")
                .linkedItemId(linkedItem != null ? linkedItem.getId() : o.getLinkedItemId())
                .linkedItemTitle(linkedItem != null ? linkedItem.getTitle() : null)
                .linkedItemImageUrl(linkedItem != null ? linkedItem.getImageUrl() : null)
                .linkedItemCategory(linkedItem != null ? linkedItem.getCategory() : null)
                .linkedItemDailyRate(linkedItem != null ? linkedItem.getDailyRate() : null)
                .linkedItemDeposit(linkedItem != null ? linkedItem.getSecurityDeposit() : null)
                .lenderTrust(trust)
                .createdAt(o.getCreatedAt())
                .build();
    }

    public WishlistOfferMessageDto mapOfferMessageToDto(WishlistOfferMessage m) {
        boolean wiped = m.isDeletedForEveryone();
        return WishlistOfferMessageDto.builder()
                .id(m.getId())
                .offerId(m.getOffer().getId())
                .senderId(m.getSender().getId())
                .senderName(m.getSender().getFullName())
                .content(wiped ? "" : ChatModerationHelper.maskLegacyProfanity(m.getContent()))
                .edited(!wiped && m.isEdited())
                .editedAt(wiped ? null : m.getEditedAt())
                .deletedForEveryone(wiped)
                .sentEpochMs(ChatModerationHelper.resolveSentEpochMs(
                        m.getSentEpochMs(),
                        m.getCreatedAt(),
                        System.currentTimeMillis()))
                .createdAt(m.getCreatedAt())
                .build();
    }
}
