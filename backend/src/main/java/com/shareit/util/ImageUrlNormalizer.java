package com.shareit.util;

/**
 * Normalizes and validates user/item image URLs across DTO mappers,
 * rewriting legacy deployment hosts or relative paths and blocking unsafe URI schemes.
 */
public final class ImageUrlNormalizer {

    private static final String ACTIVE_FILES_PREFIX = "https://circlelend.onrender.com/api/files/";

    private ImageUrlNormalizer() {
    }

    public static String normalize(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        String clean = url.trim();

        // Rewrite legacy or local file URLs to the active production backend
        if (clean.contains("share-it-wmi3.onrender.com")
                || clean.contains("share-it-xd01.onrender.com")
                || clean.contains("localhost:")
                || clean.contains("127.0.0.1:")) {
            String fileName = clean.substring(clean.lastIndexOf('/') + 1);
            return ACTIVE_FILES_PREFIX + fileName;
        }

        // Rewrite root-relative file endpoints
        if (clean.startsWith("/api/files/") || clean.startsWith("/files/")) {
            String fileName = clean.substring(clean.lastIndexOf('/') + 1);
            return ACTIVE_FILES_PREFIX + fileName;
        }

        // Permit only http/https schemes (block javascript:, data:, vbscript:, etc.)
        String lower = clean.toLowerCase();
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
            return null;
        }
        return clean;
    }
}
