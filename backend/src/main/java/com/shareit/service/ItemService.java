package com.shareit.service;

import com.shareit.dto.ItemRequestDto;
import com.shareit.dto.ItemResponseDto;
import com.shareit.model.Item;
import com.shareit.model.ItemStatus;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.ItemRepository;
import com.shareit.repository.ReviewRepository;
import com.shareit.repository.UserRepository;
import com.shareit.security.HtmlSanitizer;
import com.shareit.security.PiiMasker;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ItemService {

    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final BorrowRequestRepository borrowRequestRepository;
    private final ReviewRepository reviewRepository;
    private final ContentModerationService contentModerationService;
    private final FileStorageService fileStorageService;

    @Transactional
    public ItemResponseDto createItem(ItemRequestDto dto, String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        String combinedText = String.join("\n",
                dto.getTitle() != null ? dto.getTitle() : "",
                dto.getDescription() != null ? dto.getDescription() : "");
        try {
            contentModerationService.moderateTextAndImageUrl(combinedText, dto.getImageUrl());
        } catch (IllegalArgumentException ex) {
            fileStorageService.deleteFileByUrl(dto.getImageUrl());
            throw ex;
        }

        Item item = Item.builder()
                .title(HtmlSanitizer.sanitize(dto.getTitle()))
                .description(HtmlSanitizer.sanitize(dto.getDescription()))
                .category(HtmlSanitizer.sanitize(dto.getCategory()))
                .imageUrl(normalizeImageUrl(dto.getImageUrl()))
                .location(dto.getLocation() != null && !dto.getLocation().trim().isEmpty() ? HtmlSanitizer.sanitize(dto.getLocation()) : "Local Community")
                .latitude(dto.getLatitude())
                .longitude(dto.getLongitude())
                .dailyRate(dto.getDailyRate() != null && dto.getDailyRate() >= 0 ? dto.getDailyRate() : 0.0)
                .securityDeposit(dto.getSecurityDeposit() != null && dto.getSecurityDeposit() >= 0 ? dto.getSecurityDeposit() : 0.0)
                .status(dto.getStatus() != null ? dto.getStatus() : ItemStatus.AVAILABLE)
                .owner(user)
                .build();

        Item saved = itemRepository.save(item);
        return mapToDto(saved);
    }

    private org.springframework.data.jpa.domain.Specification<Item> buildSpecification(
            String category, String search, String location, ItemStatus status) {
        String cleanCategory = (category != null && !category.trim().isEmpty() && !category.equalsIgnoreCase("All")) ? category.trim() : null;
        String cleanSearch = (search != null && !search.trim().isEmpty()) ? search.trim() : null;
        String cleanLocation = (location != null && !location.trim().isEmpty() && !location.equalsIgnoreCase("All") && !location.equalsIgnoreCase("All India")) ? location.trim() : null;

        return (root, query, cb) -> {
            java.util.List<jakarta.persistence.criteria.Predicate> predicates = new java.util.ArrayList<>();

            if (cleanCategory != null) {
                predicates.add(cb.equal(cb.lower(root.get("category")), cleanCategory.toLowerCase()));
            }

            if (cleanSearch != null) {
                String[] terms = cleanSearch.toLowerCase().split("[,|]+");
                java.util.List<jakarta.persistence.criteria.Predicate> searchPredicates = new java.util.ArrayList<>();
                for (String term : terms) {
                    String trimmed = term.trim();
                    if (!trimmed.isEmpty()) {
                        String pattern = "%" + trimmed + "%";
                        searchPredicates.add(cb.like(cb.lower(root.get("title")), pattern));
                        searchPredicates.add(cb.like(cb.lower(root.get("description")), pattern));
                        searchPredicates.add(cb.like(cb.lower(root.get("category")), pattern));
                    }
                }
                if (!searchPredicates.isEmpty()) {
                    predicates.add(cb.or(searchPredicates.toArray(new jakarta.persistence.criteria.Predicate[0])));
                }
            }

            List<String> locationTerms = com.shareit.util.LocationQueryHelper.expandSearchTerms(cleanLocation);
            if (!locationTerms.isEmpty()) {
                java.util.List<jakarta.persistence.criteria.Predicate> locPredicates = new java.util.ArrayList<>();
                for (String term : locationTerms) {
                    locPredicates.add(cb.like(cb.lower(root.get("location")), "%" + term + "%"));
                }
                predicates.add(cb.or(locPredicates.toArray(new jakarta.persistence.criteria.Predicate[0])));
            }

            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }

            return cb.and(predicates.toArray(new jakarta.persistence.criteria.Predicate[0]));
        };
    }

    @Transactional(readOnly = true)
    public List<ItemResponseDto> getAllItems(String category, String search, String location, ItemStatus status) {
        return getAllItems(category, search, location, status, null);
    }

    @Transactional(readOnly = true)
    public List<ItemResponseDto> getAllItems(String category, String search, String location, ItemStatus status, Boolean availableToday) {
        org.springframework.data.jpa.domain.Specification<Item> spec = buildSpecification(category, search, location, status);
        List<Item> items = itemRepository.findAll(spec);
        List<ItemResponseDto> dtoList = items.stream().map(item -> this.mapToDto(item, false)).collect(Collectors.toList());

        if (Boolean.TRUE.equals(availableToday)) {
            dtoList = dtoList.stream()
                    .filter(dto -> !Boolean.TRUE.equals(dto.getIsBookedToday()) && dto.getStatus() == ItemStatus.AVAILABLE)
                    .collect(Collectors.toList());
        }

        return dtoList;
    }

    @Transactional(readOnly = true)
    public com.shareit.dto.PageResponseDto<ItemResponseDto> getPagedItems(
            String category, String search, String location, ItemStatus status, Boolean availableToday, int page, int size) {
        // Security: Enforce a hard upper ceiling on page size to prevent unbounded
        // DB fetches (heap exhaustion DoS) via crafted ?size=500000 parameters.
        int safeSize = Math.min(100, Math.max(1, size));
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(
                Math.max(0, page), safeSize, org.springframework.data.domain.Sort.by("createdAt").descending()
        );
        org.springframework.data.jpa.domain.Specification<Item> spec = buildSpecification(category, search, location, status);
        org.springframework.data.domain.Page<Item> itemPage = itemRepository.findAll(spec, pageable);

        List<ItemResponseDto> dtoList = itemPage.getContent().stream()
                .map(item -> this.mapToDto(item, false))
                .collect(Collectors.toList());

        if (Boolean.TRUE.equals(availableToday)) {
            dtoList = dtoList.stream()
                    .filter(dto -> !Boolean.TRUE.equals(dto.getIsBookedToday()) && dto.getStatus() == ItemStatus.AVAILABLE)
                    .collect(Collectors.toList());
        }

        return com.shareit.dto.PageResponseDto.<ItemResponseDto>builder()
                .content(dtoList)
                .pageNumber(itemPage.getNumber())
                .pageSize(itemPage.getSize())
                .totalElements(itemPage.getTotalElements())
                .totalPages(itemPage.getTotalPages())
                .first(itemPage.isFirst())
                .last(itemPage.isLast())
                .build();
    }

    @Transactional(readOnly = true)
    public ItemResponseDto getItemById(Long id) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Item not found with id: " + id));
        return mapToDto(item);
    }

    @Transactional(readOnly = true)
    public List<ItemResponseDto> getMyItems(String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userEmail));

        return itemRepository.findByOwnerId(user.getId())
                .stream()
                .map(item -> this.mapToDto(item, true))
                .collect(Collectors.toList());
    }

    @Transactional
    public ItemResponseDto updateItem(Long id, ItemRequestDto dto, String userEmail) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Item not found with id: " + id));

        if (!item.getOwner().getEmail().equalsIgnoreCase(userEmail)) {
            throw new AccessDeniedException("You are not authorized to update this item");
        }

        String nextTitle = dto.getTitle() != null ? dto.getTitle() : item.getTitle();
        String nextDesc = dto.getDescription() != null ? dto.getDescription() : item.getDescription();
        String nextImage = dto.getImageUrl() != null ? dto.getImageUrl() : item.getImageUrl();
        contentModerationService.moderateTextAndImageUrl(
                (nextTitle != null ? nextTitle : "") + "\n" + (nextDesc != null ? nextDesc : ""),
                nextImage);

        if (dto.getTitle() != null) {
            item.setTitle(HtmlSanitizer.sanitize(dto.getTitle()));
        }
        if (dto.getDescription() != null) {
            item.setDescription(HtmlSanitizer.sanitize(dto.getDescription()));
        }
        if (dto.getCategory() != null) {
            item.setCategory(HtmlSanitizer.sanitize(dto.getCategory()));
        }
        if (dto.getImageUrl() != null) {
            item.setImageUrl(normalizeImageUrl(dto.getImageUrl()));
        }
        if (dto.getLocation() != null) {
            item.setLocation(HtmlSanitizer.sanitize(dto.getLocation()));
        }
        if (dto.getLatitude() != null) {
            item.setLatitude(dto.getLatitude());
        }
        if (dto.getLongitude() != null) {
            item.setLongitude(dto.getLongitude());
        }
        if (dto.getDailyRate() != null && dto.getDailyRate() >= 0) {
            item.setDailyRate(dto.getDailyRate());
        }
        if (dto.getSecurityDeposit() != null && dto.getSecurityDeposit() >= 0) {
            item.setSecurityDeposit(dto.getSecurityDeposit());
        }
        if (dto.getStatus() != null) {
            item.setStatus(dto.getStatus());
        }

        Item updated = itemRepository.save(item);
        return mapToDto(updated);
    }

    @Transactional
    public void deleteItem(Long id, String userEmail) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Item not found with id: " + id));

        if (!item.getOwner().getEmail().equalsIgnoreCase(userEmail)) {
            throw new AccessDeniedException("You are not authorized to delete this item");
        }

        itemRepository.delete(item);
    }

    public ItemResponseDto mapToDto(Item item) {
        return mapToDto(item, false);
    }

    public ItemResponseDto mapToDto(Item item, boolean includeRawPhone) {
        Double avgRating = reviewRepository.getAverageRatingByItemId(item.getId());
        Long reviewCnt = reviewRepository.countReviewsByItemId(item.getId());
        boolean bookedToday = item.getStatus() == ItemStatus.BORROWED ||
                !borrowRequestRepository.findConflictingAcceptedRequests(item.getId(), LocalDate.now(), LocalDate.now()).isEmpty();

        String rawPhone = item.getOwner().getPhone();
        String displayPhone = item.getOwner().isHidePhoneNumber()
                ? PiiMasker.maskPhonePrefixOnly(rawPhone)
                : (includeRawPhone ? rawPhone : PiiMasker.maskPhone(rawPhone));

        return ItemResponseDto.builder()
                .id(item.getId())
                .title(item.getTitle())
                .description(item.getDescription())
                .category(item.getCategory())
                .imageUrl(normalizeImageUrl(item.getImageUrl()))
                .location(item.getLocation())
                .latitude(item.getLatitude())
                .longitude(item.getLongitude())
                .dailyRate(item.getDailyRate() != null ? item.getDailyRate() : 0.0)
                .securityDeposit(item.getSecurityDeposit() != null ? item.getSecurityDeposit() : 0.0)
                .status(item.getStatus())
                .averageRating(avgRating != null ? Math.round(avgRating * 10.0) / 10.0 : 0.0)
                .reviewCount(reviewCnt != null ? reviewCnt : 0L)
                .isBookedToday(bookedToday)
                .ownerId(item.getOwner().getId())
                .ownerName(item.getOwner().getFullName())
                .ownerEmail(PiiMasker.maskEmail(item.getOwner().getEmail()))
                .ownerPhone(displayPhone)
                .createdAt(item.getCreatedAt())
                .updatedAt(item.getUpdatedAt())
                .build();
    }

    private String normalizeImageUrl(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        String clean = url.trim();
        // If it was saved with old dead Render service, rewrite to active service
        if (clean.contains("share-it-wmi3.onrender.com") || clean.contains("localhost:") || clean.contains("127.0.0.1:")) {
            String fileName = clean.substring(clean.lastIndexOf('/') + 1);
            return "https://share-it-xd01.onrender.com/api/files/" + fileName;
        }
        // If it was saved as relative /api/files/... or /files/...
        if (clean.startsWith("/api/files/") || clean.startsWith("/files/")) {
            String fileName = clean.substring(clean.lastIndexOf('/') + 1);
            return "https://share-it-xd01.onrender.com/api/files/" + fileName;
        }
        // Only permit safe http/https image URLs (block javascript:, data:, vbscript:, etc.)
        String lower = clean.toLowerCase();
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
            return null;
        }
        return clean;
    }
}
