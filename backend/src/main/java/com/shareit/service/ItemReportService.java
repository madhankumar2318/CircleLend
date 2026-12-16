package com.shareit.service;

import com.shareit.dto.ItemReportRequestDto;
import com.shareit.dto.ItemReportResponseDto;
import com.shareit.model.Item;
import com.shareit.model.ItemReport;
import com.shareit.model.ItemStatus;
import com.shareit.model.User;
import com.shareit.repository.*;
import com.shareit.security.HtmlSanitizer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class ItemReportService {

    private static final int MAX_REPORTS_PER_24H = 5;
    private static final Set<String> ALLOWED_REASONS = Set.of(
            "FAKE_OR_PRANK",
            "WRONG_PHOTO",
            "INAPPROPRIATE_18_PLUS",
            "SPAM_OR_SCAM",
            "OTHER"
    );

    private final ItemRepository itemRepository;
    private final ItemReportRepository itemReportRepository;
    private final UserRepository userRepository;
    private final BorrowRequestRepository borrowRequestRepository;
    private final ReviewRepository reviewRepository;
    private final FavoriteItemRepository favoriteItemRepository;
    private final FileStorageService fileStorageService;
    private final NotificationService notificationService;
    private final GeminiRefereeService geminiRefereeService;

    @Transactional(readOnly = true)
    public boolean hasUserReported(Long itemId, String userEmail) {
        User reporter = userRepository.findByEmail(userEmail).orElse(null);
        if (reporter == null) return false;
        return itemReportRepository.existsByItemIdAndReporterId(itemId, reporter.getId());
    }

    @Transactional
    public ItemReportResponseDto reportItem(Long itemId, ItemReportRequestDto dto, String userEmail) {
        User reporter = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found."));

        Item item = itemRepository.findById(itemId)
                .orElseThrow(() -> new IllegalArgumentException("This listing is no longer available."));

        if (item.getOwner().getId().equals(reporter.getId())) {
            throw new IllegalArgumentException("You cannot report your own listing.");
        }

        if (itemReportRepository.existsByItemIdAndReporterId(itemId, reporter.getId())) {
            throw new IllegalArgumentException("You have already reported this listing.");
        }

        LocalDateTime since24h = ZonedDateTime.now(ZoneId.of("Asia/Kolkata")).minusHours(24).toLocalDateTime();
        if (itemReportRepository.countByReporterIdAndCreatedAtAfter(reporter.getId(), since24h) >= MAX_REPORTS_PER_24H) {
            throw new IllegalArgumentException("Daily report limit reached (5 per 24 hours). Please try again later.");
        }

        String rawReason = dto.getReason() != null ? dto.getReason().trim().toUpperCase() : "OTHER";
        String reason = ALLOWED_REASONS.contains(rawReason) ? rawReason : "OTHER";
        String cleanDetails = dto.getDetails() != null && !dto.getDetails().isBlank()
                ? HtmlSanitizer.sanitize(dto.getDetails().trim())
                : null;
        if (cleanDetails == null) {
            throw new IllegalArgumentException("Please describe the problem in additional details.");
        }

        // Run fair Gemini Vision Referee check on the listing + photo
        GeminiRefereeService.RefereeVerdict verdict = geminiRefereeService.evaluateListing(item, reason, cleanDetails);

        String itemTitle = item.getTitle();
        String itemImageUrl = item.getImageUrl();
        User owner = item.getOwner();

        String aiVerdict;
        boolean itemRemoved = false;
        boolean itemHidden = false;
        String responseMessage;

        if ("REMOVE".equals(verdict.action())) {
            boolean hasBookings = !borrowRequestRepository.findByItemId(itemId).isEmpty();
            boolean hasReviews = reviewRepository.countReviewsByItemId(itemId) > 0;

            if (hasBookings || hasReviews) {
                // Protect active/historical borrow records & reviews by hiding instead of deleting
                aiVerdict = "HIDDEN_BY_AI";
                itemHidden = true;
                item.setStatus(ItemStatus.UNAVAILABLE);
                itemRepository.save(item);

                notificationService.sendNotification(
                        owner,
                        "Listing Hidden After Review",
                        "Your listing '" + itemTitle + "' was hidden after an automated review. Reason: " + verdict.reason(),
                        "ITEM_FLAGGED",
                        "/dashboard"
                );
                notificationService.sendNotification(
                        reporter,
                        "Action Taken on Report",
                        "Thanks for helping keep Share-It safe! '" + itemTitle + "' has been hidden following automated review.",
                        "REPORT_ACTION_TAKEN",
                        "/"
                );
                responseMessage = "Our automated review confirmed an issue (" + verdict.reason()
                        + "). Because this listing has booking history, it has been hidden and the owner has been notified.";
            } else {
                // No booking history or reviews — safe to delete listing and its image completely
                aiVerdict = "REMOVED_BY_AI";
                itemRemoved = true;

                notificationService.sendNotification(
                        owner,
                        "Listing Removed After Review",
                        "Your listing '" + itemTitle + "' was automatically removed because it did not meet Share-It guidelines. Reason: " + verdict.reason(),
                        "ITEM_REMOVED",
                        "/dashboard"
                );
                notificationService.sendNotification(
                        reporter,
                        "Action Taken on Report",
                        "Thanks for helping keep Share-It safe! '" + itemTitle + "' has been removed following automated review.",
                        "REPORT_ACTION_TAKEN",
                        "/"
                );

                favoriteItemRepository.deleteByItemId(itemId);
                itemRepository.delete(item);
                fileStorageService.deleteFileByUrl(itemImageUrl);

                responseMessage = "Our automated review confirmed this listing violated guidelines (" + verdict.reason()
                        + "). It has been removed and both you and the owner have been notified.";
            }
        } else if ("KEEP".equals(verdict.action())) {
            aiVerdict = "KEPT_GENUINE";
            notificationService.sendNotification(
                    reporter,
                    "Report Review Complete",
                    "Our automated review found '" + itemTitle + "' appears to be a genuine and safe listing, so it remains live.",
                    "REPORT_DISMISSED",
                    "/items/" + itemId
            );
            responseMessage = "Our automated review verified that this listing appears genuine and safe ("
                    + verdict.reason() + "), so it will stay live.";
        } else {
            aiVerdict = "FLAGGED_UNCERTAIN";
            notificationService.sendNotification(
                    reporter,
                    "Report Received",
                    "Thank you for reporting '" + itemTitle + "'. Your report has been recorded.",
                    "REPORT_RECEIVED",
                    "/items/" + itemId
            );
            responseMessage = "Thank you for reporting. Your report has been saved (" + verdict.reason()
                    + "). We never remove listings automatically when confidence is low.";
        }

        ItemReport report = ItemReport.builder()
                .itemId(itemId)
                .itemTitle(itemTitle)
                .reporter(reporter)
                .reason(reason)
                .details(cleanDetails)
                .aiVerdict(aiVerdict)
                .aiReason(verdict.reason())
                .aiConfidence(verdict.confidence())
                .build();
        itemReportRepository.save(report);

        log.info("Processed item report itemId={} verdict={} removed={} hidden={}", itemId, aiVerdict, itemRemoved, itemHidden);

        return ItemReportResponseDto.builder()
                .outcome(aiVerdict)
                .message(responseMessage)
                .itemRemoved(itemRemoved)
                .itemHidden(itemHidden)
                .alreadyReported(false)
                .build();
    }
}
