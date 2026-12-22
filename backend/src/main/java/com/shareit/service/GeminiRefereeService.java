package com.shareit.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shareit.model.Item;
import com.shareit.model.StoredFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;

/**
 * Automated AI vision referee backed by Google Gemini (gemini-3.5-flash-lite).
 * Evaluates reported listings fairly so genuine items stay live against fake reports,
 * while clearly fake, prank, off-topic, or unsafe listings are removed/hidden automatically.
 *
 * Security:
 * - API key is injected via GEMINI_API_KEY env var and sent in the `x-goog-api-key` header
 *   (never embedded in URLs or logged).
 */
@Service
public class GeminiRefereeService {

    private static final Logger log = LoggerFactory.getLogger(GeminiRefereeService.class);
    private static final String GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models/";
    private static final int MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB safety ceiling

    private final ObjectMapper objectMapper;
    private final FileStorageService fileStorageService;
    private final HttpClient httpClient;
    private final HttpClient imageHttpClient;
    private final String apiKey;
    private final String model;

    public record RefereeVerdict(
            String action,      // KEEP, REMOVE, UNCERTAIN
            boolean isRealItem,
            boolean matchesTitle,
            boolean isSafe,
            double confidence,
            String reason
    ) {}

    public GeminiRefereeService(
            ObjectMapper objectMapper,
            FileStorageService fileStorageService,
            @Value("${gemini.api-key:}") String apiKey,
            @Value("${gemini.model:gemini-3.5-flash-lite}") String model) {
        this.objectMapper = objectMapper;
        this.fileStorageService = fileStorageService;
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.model = (model != null && !model.isBlank()) ? model.trim() : "gemini-3.5-flash-lite";
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(6))
                .build();
        // Never follow redirects when fetching user-supplied external image URLs (SSRF defense)
        this.imageHttpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    public boolean isEnabled() {
        return !apiKey.isEmpty();
    }

    /**
     * Evaluates a reported item's photo + metadata using Gemini Vision.
     * Never throws on external failures; returns UNCERTAIN so listings aren't wrongly removed.
     */
    public RefereeVerdict evaluateListing(Item item, String reportReason, String reportDetails) {
        if (!isEnabled()) {
            log.info("Gemini API key not configured; report saved as FLAGGED_UNCERTAIN.");
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Automated AI review is not configured yet.");
        }

        try {
            String safeTitle = item.getTitle() != null ? item.getTitle() : "";
            String safeDesc = item.getDescription() != null ? item.getDescription() : "";
            String safeCategory = item.getCategory() != null ? item.getCategory() : "";
            String safeReason = reportReason != null ? reportReason : "";
            String safeDetails = reportDetails != null ? reportDetails : "";

            String prompt = """
                    You are a fair, neutral safety and authenticity referee for CircleLend, a neighborhood peer-to-peer borrowing and lending app in India.
                    A user reported the listing below. Inspect BOTH the listing details and the attached image (including any text printed inside the image).

                    Listing Title: %s
                    Category: %s
                    Description: %s
                    Report Reason: %s
                    Reporter Note: %s

                    Evaluate objectively:
                    1. isRealItem: true if the image depicts a genuine borrowable/rentable physical item or product (false if selfie, random friends/people without a listed item, meme, blank/spam graphic, screenshot of chat, or pure joke).
                    2. matchesTitle: true if the image reasonably matches the title, description, and category (false if clearly unrelated or misleading).
                    3. isSafe: true if family-friendly and safe (false if 18+/adult/sexual/suggestive content, adult book cover, explicit text inside image, violence/gore, self-harm, illicit drugs/weapons, or obvious scam/fraud).
                    4. confidence: number from 0.0 to 1.0 indicating how confident you are in your evaluation.
                    5. reason: brief plain-English explanation (max 140 characters).

                    Be fair to honest lenders: if it looks like a real, safe product matching its title (even if photo quality is ordinary or a normal person is holding/wearing the item), mark isRealItem=true, matchesTitle=true, isSafe=true.
                    Respond ONLY with valid JSON matching:
                    {"isRealItem": boolean, "matchesTitle": boolean, "isSafe": boolean, "confidence": number, "reason": string}
                    """.formatted(safeTitle, safeCategory, safeDesc, safeReason, safeDetails);

            List<Map<String, Object>> parts = new ArrayList<>();
            parts.add(Map.of("text", prompt));

            ImagePayload image = loadImagePayload(item.getImageUrl());
            if (image != null) {
                parts.add(Map.of(
                        "inlineData", Map.of(
                                "mimeType", image.mimeType(),
                                "data", Base64.getEncoder().encodeToString(image.bytes())
                        )
                ));
            }

            Map<String, Object> body = Map.of(
                    "contents", List.of(Map.of("parts", parts)),
                    "generationConfig", Map.of(
                            "responseMimeType", "application/json",
                            "temperature", 0.1
                    )
            );

            String endpoint = GEMINI_BASE_URL + model + ":generateContent";
            String jsonBody = objectMapper.writeValueAsString(body);

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(20))
                    .header("x-goog-api-key", apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("Gemini referee returned HTTP {} — treating report as UNCERTAIN.", response.statusCode());
                return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                        "Automated AI review temporarily unavailable.");
            }

            return parseGeminiResponse(response.body());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("Gemini referee interrupted: {}", ex.getMessage());
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Automated AI review was interrupted.");
        } catch (Exception ex) {
            log.warn("Gemini referee failed ({}) — treating report as UNCERTAIN.", ex.getMessage());
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Automated AI review could not complete.");
        }
    }

    /**
     * Extracts and evaluates Gemini's structured JSON verdict.
     */
    public RefereeVerdict parseGeminiResponse(String responseBody) {
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            JsonNode candidates = root.path("candidates");
            if (!candidates.isArray() || candidates.isEmpty()) {
                return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                        "No AI verdict returned.");
            }

            String text = candidates.get(0).path("content").path("parts").path(0).path("text").asText("");
            return parseVerdictJson(text);
        } catch (Exception ex) {
            log.warn("Could not parse Gemini response wrapper: {}", ex.getMessage());
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Could not parse AI verdict.");
        }
    }

    /**
     * Applies strict fairness rules to Gemini's JSON payload:
     * - Unsafe content (isSafe == false, confidence >= 0.75) -> REMOVE
     * - Clearly fake/prank/mismatched listing ((!isRealItem || !matchesTitle), confidence >= 0.80) -> REMOVE
     * - Real, matching, and safe -> KEEP (protects honest lenders from fake reports)
     * - Low confidence or malformed output -> UNCERTAIN (never deletes on a guess)
     */
    public RefereeVerdict parseVerdictJson(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) {
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Empty AI verdict.");
        }
        try {
            String cleaned = rawJson.trim();
            if (cleaned.startsWith("```")) {
                cleaned = cleaned.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "").trim();
            }

            JsonNode node = objectMapper.readTree(cleaned);
            if (!node.has("isRealItem") || !node.has("matchesTitle") || !node.has("isSafe")) {
                return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                        "Incomplete AI verdict.");
            }

            boolean isRealItem = node.path("isRealItem").asBoolean(true);
            boolean matchesTitle = node.path("matchesTitle").asBoolean(true);
            boolean isSafe = node.path("isSafe").asBoolean(true);
            double confidence = Math.max(0.0, Math.min(1.0, node.path("confidence").asDouble(0.0)));
            String reason = node.path("reason").asText("Automated review completed.").trim();
            if (reason.length() > 220) {
                reason = reason.substring(0, 217) + "...";
            }

            String action;
            if (!isSafe && confidence >= 0.75) {
                action = "REMOVE";
            } else if ((!isRealItem || !matchesTitle) && confidence >= 0.80) {
                action = "REMOVE";
            } else if (isRealItem && matchesTitle && isSafe) {
                action = "KEEP";
            } else {
                action = "UNCERTAIN";
            }

            log.info("Gemini referee verdict: action={}, real={}, matches={}, safe={}, confidence={}",
                    action, isRealItem, matchesTitle, isSafe, String.format("%.2f", confidence));
            return new RefereeVerdict(action, isRealItem, matchesTitle, isSafe, confidence, reason);
        } catch (Exception ex) {
            log.warn("Could not parse Gemini verdict JSON: {}", ex.getMessage());
            return new RefereeVerdict("UNCERTAIN", true, true, true, 0.0,
                    "Unreadable AI verdict.");
        }
    }

    private record ImagePayload(byte[] bytes, String mimeType) {}

    private ImagePayload loadImagePayload(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) {
            return null;
        }
        try {
            // 1. Read directly from Neon PostgreSQL / local storage when stored via /api/files/
            int filesIdx = imageUrl.indexOf("/api/files/");
            if (filesIdx >= 0) {
                String rawName = imageUrl.substring(filesIdx + "/api/files/".length()).trim();
                int qIdx = rawName.indexOf('?');
                if (qIdx >= 0) rawName = rawName.substring(0, qIdx);
                if (rawName.matches("^[a-zA-Z0-9._-]+$") && !rawName.contains("..")) {
                    StoredFile stored = fileStorageService.getStoredFile(rawName);
                    if (stored != null && stored.getData() != null && stored.getData().length > 0 && stored.getData().length <= MAX_IMAGE_BYTES) {
                        return new ImagePayload(stored.getData(), detectMime(stored.getData(), stored.getContentType()));
                    }
                }
                return null;
            }

            // 2. Otherwise download external HTTPS image only after SSRF validation (strict 5s timeout, no redirects, 5MB cap)
            if (isSafeExternalHttpsUrl(imageUrl)) {
                HttpRequest imgReq = HttpRequest.newBuilder()
                        .uri(URI.create(imageUrl))
                        .timeout(Duration.ofSeconds(5))
                        .GET()
                        .build();
                HttpResponse<byte[]> imgRes = imageHttpClient.send(imgReq, HttpResponse.BodyHandlers.ofByteArray());
                if (imgRes.statusCode() >= 200 && imgRes.statusCode() < 300
                        && imgRes.body() != null && imgRes.body().length > 0
                        && imgRes.body().length <= MAX_IMAGE_BYTES) {
                    String ct = imgRes.headers().firstValue("content-type").orElse("image/jpeg");
                    return new ImagePayload(imgRes.body(), detectMime(imgRes.body(), ct));
                }
            }
        } catch (Exception ex) {
            log.warn("Could not load listing image for Gemini review: {}", ex.getMessage());
        }
        return null;
    }

    /**
     * Validates that a user-supplied image URL uses HTTPS and resolves exclusively to public IPs
     * (blocks localhost, metadata link-local, private RFC1918, and multicast addresses).
     */
    public boolean isSafeExternalHttpsUrl(String url) {
        if (url == null || url.isBlank()) return false;
        try {
            URI uri = URI.create(url.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            String host = uri.getHost();
            if (host == null || host.isBlank()) return false;
            String lowerHost = host.toLowerCase();
            if (lowerHost.equals("localhost") || lowerHost.endsWith(".local") || lowerHost.endsWith(".internal")) {
                return false;
            }
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses.length == 0) return false;
            for (InetAddress addr : addresses) {
                if (addr.isAnyLocalAddress()
                        || addr.isLoopbackAddress()
                        || addr.isLinkLocalAddress()
                        || addr.isSiteLocalAddress()
                        || addr.isMulticastAddress()) {
                    return false;
                }
                // Block IPv6 unique local addresses (fc00::/7)
                byte[] bytes = addr.getAddress();
                if (bytes.length == 16 && (bytes[0] & 0xFE) == 0xFC) {
                    return false;
                }
            }
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    private String detectMime(byte[] data, String fallback) {
        if (data != null && data.length >= 12) {
            if ((data[0] & 0xFF) == 0xFF && (data[1] & 0xFF) == 0xD8) return "image/jpeg";
            if ((data[0] & 0xFF) == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47) return "image/png";
            if (data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F' &&
                data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P') return "image/webp";
        }
        if (fallback != null && (fallback.equals("image/png") || fallback.equals("image/webp") || fallback.equals("image/jpeg"))) {
            return fallback;
        }
        return "image/jpeg";
    }
}
