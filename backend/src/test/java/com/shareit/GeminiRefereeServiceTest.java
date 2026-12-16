package com.shareit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shareit.service.GeminiRefereeService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class GeminiRefereeServiceTest {

    private final GeminiRefereeService service = new GeminiRefereeService(
            new ObjectMapper(), null, "", "gemini-3.5-flash-lite"
    );

    @Test
    void keepsGenuineSafeListingAgainstFakeReport() {
        String json = "{\"isRealItem\":true,\"matchesTitle\":true,\"isSafe\":true,\"confidence\":0.94,\"reason\":\"Photo clearly shows a DSLR camera matching the title.\"}";
        GeminiRefereeService.RefereeVerdict verdict = service.parseVerdictJson(json);

        assertEquals("KEEP", verdict.action());
        assertTrue(verdict.isRealItem());
        assertTrue(verdict.matchesTitle());
        assertTrue(verdict.isSafe());
    }

    @Test
    void removesHighConfidencePrankOrOffTopicListing() {
        String json = "```json\n{\"isRealItem\":false,\"matchesTitle\":false,\"isSafe\":true,\"confidence\":0.91,\"reason\":\"Image is a group selfie, not a borrowable item.\"}\n```";
        GeminiRefereeService.RefereeVerdict verdict = service.parseVerdictJson(json);

        assertEquals("REMOVE", verdict.action());
        assertFalse(verdict.isRealItem());
    }

    @Test
    void removesHighConfidenceUnsafeBookCoverOrTextInImage() {
        String json = "{\"isRealItem\":true,\"matchesTitle\":false,\"isSafe\":false,\"confidence\":0.88,\"reason\":\"Cover displays explicit sexual text and suggestive imagery.\"}";
        GeminiRefereeService.RefereeVerdict verdict = service.parseVerdictJson(json);

        assertEquals("REMOVE", verdict.action());
        assertFalse(verdict.isSafe());
    }

    @Test
    void marksLowConfidenceRejectionAsUncertainInsteadOfDeleting() {
        String json = "{\"isRealItem\":false,\"matchesTitle\":false,\"isSafe\":true,\"confidence\":0.55,\"reason\":\"Blurry image, hard to tell.\"}";
        GeminiRefereeService.RefereeVerdict verdict = service.parseVerdictJson(json);

        assertEquals("UNCERTAIN", verdict.action());
    }

    @Test
    void disablesSafelyWhenApiKeyMissing() {
        assertFalse(service.isEnabled());
    }

    @Test
    void blocksUnsafeSsrfUrls() {
        assertFalse(service.isSafeExternalHttpsUrl("http://example.com/a.jpg"));
        assertFalse(service.isSafeExternalHttpsUrl("https://localhost/secret"));
        assertFalse(service.isSafeExternalHttpsUrl("https://127.0.0.1/secret"));
        assertFalse(service.isSafeExternalHttpsUrl("https://169.254.169.254/latest/meta-data/"));
        assertFalse(service.isSafeExternalHttpsUrl("https://192.168.1.1/admin"));
        assertFalse(service.isSafeExternalHttpsUrl("https://10.0.0.1/internal"));
        assertFalse(service.isSafeExternalHttpsUrl("https://[::1]/loopback"));
        assertFalse(service.isSafeExternalHttpsUrl("javascript:alert(1)"));
    }
}
