package com.shareit.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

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
 * Automated content safety moderation backed by OpenAI's omni-moderation-latest API.
 * Evaluates text and images before persistence so unsafe/18+ content is rejected immediately.
 */
@Service
public class ContentModerationService {

    private static final Logger log = LoggerFactory.getLogger(ContentModerationService.class);
    private static final String MODERATION_ENDPOINT = "https://api.openai.com/v1/moderations";
    private static final String MODERATION_MODEL = "omni-moderation-latest";
    private static final String BLOCKED_MESSAGE =
            "This content was blocked because it violates CircleLend community safety guidelines (18+, explicit, or harmful content is not permitted).";

    /**
     * Community-safe score thresholds applied in addition to OpenAI's default `flagged` boolean.
     * OpenAI's default threshold (~0.60+) allows mild/suggestive explicit text and images
     * (e.g., text score 0.24-0.58 and suggestive cover image score 0.12), while tested normal
     * household/rental listings score <= 0.02 text and ~0.000 images.
     */
    private static final Map<String, Double> CATEGORY_THRESHOLDS = Map.ofEntries(
            Map.entry("sexual", 0.05),
            Map.entry("sexual/minors", 0.02),
            Map.entry("illicit", 0.08),
            Map.entry("illicit/violent", 0.08),
            Map.entry("violence", 0.20),
            Map.entry("violence/graphic", 0.05),
            Map.entry("harassment", 0.30),
            Map.entry("harassment/threatening", 0.10),
            Map.entry("hate", 0.25),
            Map.entry("hate/threatening", 0.10),
            Map.entry("self-harm", 0.10),
            Map.entry("self-harm/intent", 0.05),
            Map.entry("self-harm/instructions", 0.05)
    );

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String apiKey;

    public ContentModerationService(
            ObjectMapper objectMapper,
            @Value("${openai.api-key:}") String apiKey) {
        this.objectMapper = objectMapper;
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public boolean isEnabled() {
        return !apiKey.isEmpty();
    }

    /**
     * Moderates one or more text fields together. Throws IllegalArgumentException if flagged.
     */
    public void moderateText(String... texts) {
        if (!isEnabled() || texts == null || texts.length == 0) {
            return;
        }
        StringBuilder combined = new StringBuilder();
        for (String t : texts) {
            if (t != null && !t.isBlank()) {
                if (combined.length() > 0) combined.append('\n');
                combined.append(t.trim());
            }
        }
        if (combined.length() == 0) {
            return;
        }
        executeModeration(Map.of(
                "model", MODERATION_MODEL,
                "input", combined.toString()
        ));
    }

    /**
     * Moderates raw uploaded image bytes as a base64 data URI before storing anywhere.
     */
    public void moderateImageBytes(byte[] imageBytes, String mimeType) {
        if (!isEnabled() || imageBytes == null || imageBytes.length == 0) {
            return;
        }
        String safeMime = (mimeType != null && !mimeType.isBlank()) ? mimeType : "image/jpeg";
        String base64 = Base64.getEncoder().encodeToString(imageBytes);
        String dataUri = "data:" + safeMime + ";base64," + base64;

        List<Map<String, Object>> input = List.of(
                Map.of("type", "image_url", "image_url", Map.of("url", dataUri))
        );
        executeModeration(Map.of(
                "model", MODERATION_MODEL,
                "input", input
        ));
    }

    /**
     * Moderates combined text and (when external HTTP/HTTPS and not already moderated on upload)
     * image URL before item persistence.
     */
    public void moderateTextAndImageUrl(String text, String imageUrl) {
        if (!isEnabled()) {
            return;
        }
        boolean isInternalFile = imageUrl != null && imageUrl.contains("/api/files/");
        boolean isExternalUrl = imageUrl != null
                && !isInternalFile
                && (imageUrl.startsWith("https://") || imageUrl.startsWith("http://"));

        if (!isExternalUrl) {
            moderateText(text);
            return;
        }

        List<Map<String, Object>> input = new ArrayList<>();
        if (text != null && !text.isBlank()) {
            input.add(Map.of("type", "text", "text", text.trim()));
        }
        input.add(Map.of("type", "image_url", "image_url", Map.of("url", imageUrl.trim())));
        executeModeration(Map.of(
                "model", MODERATION_MODEL,
                "input", input
        ));
    }

    /**
     * Parses OpenAI moderation JSON response and throws IllegalArgumentException if either
     * OpenAI sets `flagged: true` or any category score exceeds our community-safe threshold.
     */
    void evaluateResponseBody(String responseBody) {
        if (responseBody == null || responseBody.isBlank()) {
            return;
        }
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            JsonNode results = root.path("results");
            if (results.isArray() && !results.isEmpty()) {
                JsonNode first = results.get(0);
                if (first.path("flagged").asBoolean(false)) {
                    log.warn("Blocked unsafe content via OpenAI moderation (flagged=true).");
                    throw new IllegalArgumentException(BLOCKED_MESSAGE);
                }
                JsonNode scores = first.path("category_scores");
                if (scores.isObject()) {
                    for (Map.Entry<String, Double> entry : CATEGORY_THRESHOLDS.entrySet()) {
                        String category = entry.getKey();
                        double threshold = entry.getValue();
                        double score = scores.path(category).asDouble(0.0);
                        if (score >= threshold) {
                            log.warn("Blocked unsafe content via OpenAI moderation (category={}, score={}, threshold={}).",
                                    category, String.format("%.3f", score), threshold);
                            throw new IllegalArgumentException(BLOCKED_MESSAGE);
                        }
                    }
                }
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Could not parse moderation response: {}", ex.getMessage());
        }
    }

    private void executeModeration(Map<String, Object> payload) {
        try {
            String jsonBody = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(MODERATION_ENDPOINT))
                    .timeout(Duration.ofSeconds(12))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                evaluateResponseBody(response.body());
            } else {
                log.warn("OpenAI moderation returned HTTP {} — skipping block for availability.", response.statusCode());
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("OpenAI moderation interrupted: {}", ex.getMessage());
        } catch (Exception ex) {
            log.warn("OpenAI moderation call failed ({}): skipping block for availability.", ex.getMessage());
        }
    }
}
