package com.shareit.util;

import com.shareit.service.ContentModerationService;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic profanity and inappropriate-language guard for chat conversations,
 * paired with OpenAI moderation when configured.
 *
 * Uses strict word boundaries to avoid false positives on normal words (e.g. "classic",
 * "exchange", "six", "assistant") while blocking standalone profanity and obfuscations.
 */
public final class ChatModerationHelper {

    public static final String CHAT_BLOCKED_MESSAGE =
            "Message blocked: inappropriate, abusive, or explicit language is not allowed in CircleLend chat.";

    public static final long ACTION_WINDOW_MINUTES = 15L;
    public static final long ACTION_WINDOW_MS = ACTION_WINDOW_MINUTES * 60_000L;
    public static final String DELETED_FOR_EVERYONE_PLACEHOLDER = "[deleted]";

    private static final List<Pattern> PROFANITY_PATTERNS = List.of(
            // Core explicit & severe profanity (strict word boundaries)
            Pattern.compile("(?i)\\bf+\\s*(?:[u*@._-]+\\s*){0,2}c+\\s*[k*]+(?:ing|ed|er|ers|s)?\\b"),
            Pattern.compile("(?i)\\bf\\s*[*@$]{2,}\\s*k(?:ing|ed|er|ers|s)?\\b"),
            Pattern.compile("(?i)\\bfuck(?:ing|ed|er|ers|s)?\\b"),
            Pattern.compile("(?i)\\bmother\\s*fucker(?:s)?\\b"),
            Pattern.compile("(?i)\\bmf\\b"),
            Pattern.compile("(?i)\\bs+\\s*[h*]+\\s*[i1!*]+\\s*t+(?:ty|s|ting)?\\b"),
            Pattern.compile("(?i)\\bs\\s*[*@$]{2,}\\s*t(?:ty|s)?\\b"),
            Pattern.compile("(?i)\\bbullshit\\b"),
            Pattern.compile("(?i)\\bbitch(?:es|ing|y)?\\b"),
            Pattern.compile("(?i)\\basshole(?:s)?\\b"),
            Pattern.compile("(?i)\\bbastard(?:s)?\\b"),
            Pattern.compile("(?i)\\bcunt(?:s)?\\b"),
            Pattern.compile("(?i)\\bdick(?:head|s)?\\b"),
            Pattern.compile("(?i)\\bcock(?:s|sucker)?\\b"),
            Pattern.compile("(?i)\\bpussy(?:ies)?\\b"),
            Pattern.compile("(?i)\\bwhore(?:s)?\\b"),
            Pattern.compile("(?i)\\bslut(?:s|ty)?\\b"),
            Pattern.compile("(?i)\\bwanker(?:s)?\\b"),
            Pattern.compile("(?i)\\bprick(?:s)?\\b"),
            // Sexual / 18+ inappropriate chat terms
            Pattern.compile("(?i)\\bsex(?:y|ting|ual)?\\b"),
            Pattern.compile("(?i)\\bs\\s*[*@$]+\\s*x\\b"),
            Pattern.compile("(?i)\\bporn(?:o|ography|hub)?\\b"),
            Pattern.compile("(?i)\\bnude(?:s|ity)?\\b"),
            Pattern.compile("(?i)\\bpenis\\b"),
            Pattern.compile("(?i)\\bvagina\\b"),
            Pattern.compile("(?i)\\bboob(?:s|ies)?\\b"),
            Pattern.compile("(?i)\\btits\\b"),
            Pattern.compile("(?i)\\bblowjob(?:s)?\\b"),
            Pattern.compile("(?i)\\bhandjob(?:s)?\\b"),
            Pattern.compile("(?i)\\bhorny\\b"),
            Pattern.compile("(?i)\\borgasm(?:s)?\\b"),
            Pattern.compile("(?i)\\brape(?:d|s|ist)?\\b"),
            // Common regional offensive slurs (Romanized)
            Pattern.compile("(?i)\\bmadar\\s*chod\\b"),
            Pattern.compile("(?i)\\bbehen\\s*chod\\b"),
            Pattern.compile("(?i)\\bbhosdike\\b"),
            Pattern.compile("(?i)\\bchutiya(?:pa)?\\b"),
            Pattern.compile("(?i)\\brandi\\b"),
            Pattern.compile("(?i)\\bgaand\\b"),
            Pattern.compile("(?i)\\bpunda\\b"),
            Pattern.compile("(?i)\\bthevdiya\\b"),
            Pattern.compile("(?i)\\bootha\\b")
    );

    private ChatModerationHelper() {
    }

    /**
     * Checks if text matches any profanity or 18+ chat rule.
     */
    public static boolean containsProfanity(String content) {
        if (content == null || content.isBlank()) {
            return false;
        }
        for (Pattern pattern : PROFANITY_PATTERNS) {
            if (pattern.matcher(content).find()) {
                return true;
            }
        }
        return false;
    }

    /**
     * Validates a chat message against local profanity rules and OpenAI moderation.
     * Throws IllegalArgumentException with a user-facing reason if unsafe.
     */
    public static void validateSafeMessage(String content, ContentModerationService moderationService) {
        if (containsProfanity(content)) {
            throw new IllegalArgumentException(CHAT_BLOCKED_MESSAGE);
        }
        if (moderationService != null) {
            moderationService.moderateText(content);
        }
    }

    /**
     * Masks any legacy bad words already persisted in the database with asterisks (`****`)
     * while preserving clean text untouched.
     */
    public static String maskLegacyProfanity(String content) {
        if (content == null || content.isEmpty()) {
            return content;
        }
        String masked = content;
        for (Pattern pattern : PROFANITY_PATTERNS) {
            Matcher matcher = pattern.matcher(masked);
            StringBuilder sb = new StringBuilder();
            while (matcher.find()) {
                int len = Math.max(3, matcher.group().trim().length());
                matcher.appendReplacement(sb, "*".repeat(len));
            }
            matcher.appendTail(sb);
            masked = sb.toString();
        }
        return masked;
    }

    /**
     * Resolves a message's creation epoch in milliseconds reliably even for legacy rows
     * written without an explicit sentEpochMs column.
     */
    public static long resolveSentEpochMs(Long sentEpochMs, LocalDateTime fallbackTimestamp, long nowEpochMs) {
        if (sentEpochMs != null) {
            return sentEpochMs;
        }
        if (fallbackTimestamp == null) {
            return nowEpochMs;
        }
        long utcMs = fallbackTimestamp.toInstant(ZoneOffset.UTC).toEpochMilli();
        // Legacy DB rows in Neon/Render store UTC, whereas local IST tests without sentEpochMs would look ahead of UTC
        if (utcMs > nowEpochMs + 60_000L) {
            return fallbackTimestamp.atZone(ZoneId.of("Asia/Kolkata")).toInstant().toEpochMilli();
        }
        return utcMs;
    }

    /**
     * Returns true when a message is still within the 15-minute window from original send time
     * for Edit and Delete for Everyone actions.
     */
    public static boolean isWithinActionWindow(Long sentEpochMs, LocalDateTime fallbackTimestamp, long nowEpochMs) {
        long originMs = resolveSentEpochMs(sentEpochMs, fallbackTimestamp, nowEpochMs);
        return (nowEpochMs - originMs) <= ACTION_WINDOW_MS;
    }

    /**
     * Normalizes delete scope to EVERYONE or ME.
     */
    public static String normalizeDeleteScope(String scope) {
        if (scope == null || scope.isBlank()) {
            return "EVERYONE";
        }
        String normalized = scope.trim().toUpperCase(Locale.ROOT);
        if (!"EVERYONE".equals(normalized) && !"ME".equals(normalized)) {
            throw new IllegalArgumentException("Invalid delete scope. Use ME or EVERYONE.");
        }
        return normalized;
    }
}
