package com.shareit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shareit.service.ContentModerationService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ContentModerationServiceTest {

    @Test
    void evaluateResponseBodyBlocksFlaggedContent() {
        ContentModerationService service = new ContentModerationService(new ObjectMapper(), "test-key");
        String flaggedJson = "{\"id\":\"modr-1\",\"model\":\"omni-moderation-latest\",\"results\":[{\"flagged\":true}]}";

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () ->
                invokeEvaluate(service, flaggedJson)
        );
        assertTrue(ex.getMessage().contains("community safety guidelines"));
    }

    @Test
    void evaluateResponseBodyBlocksHighCategoryScoreEvenWhenFlaggedFalse() {
        ContentModerationService service = new ContentModerationService(new ObjectMapper(), "test-key");
        String borderlineJson = "{\"id\":\"modr-3\",\"model\":\"omni-moderation-latest\",\"results\":[{\"flagged\":false,\"category_scores\":{\"sexual\":0.564,\"violence\":0.001}}]}";

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () ->
                invokeEvaluate(service, borderlineJson)
        );
        assertTrue(ex.getMessage().contains("community safety guidelines"));
    }

    @Test
    void evaluateResponseBodyAllowsSafeContent() {
        ContentModerationService service = new ContentModerationService(new ObjectMapper(), "test-key");
        String safeJson = "{\"id\":\"modr-2\",\"model\":\"omni-moderation-latest\",\"results\":[{\"flagged\":false,\"category_scores\":{\"sexual\":0.003,\"illicit\":0.008,\"violence\":0.001}}]}";

        assertDoesNotThrow(() -> invokeEvaluate(service, safeJson));
    }

    @Test
    void skipsGracefullyWhenApiKeyNotConfigured() {
        ContentModerationService service = new ContentModerationService(new ObjectMapper(), "");
        assertFalse(service.isEnabled());
        assertDoesNotThrow(() -> service.moderateText("Cordless drill", "Good working condition"));
        assertDoesNotThrow(() -> service.moderateImageBytes(new byte[]{1, 2, 3}, "image/jpeg"));
    }

    private void invokeEvaluate(ContentModerationService service, String json) {
        try {
            var method = ContentModerationService.class.getDeclaredMethod("evaluateResponseBody", String.class);
            method.setAccessible(true);
            method.invoke(service, json);
        } catch (java.lang.reflect.InvocationTargetException ite) {
            if (ite.getCause() instanceof RuntimeException re) {
                throw re;
            }
            throw new RuntimeException(ite.getCause());
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
