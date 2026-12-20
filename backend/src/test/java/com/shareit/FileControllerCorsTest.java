package com.shareit;

import com.shareit.controller.FileController;
import com.shareit.model.StoredFile;
import com.shareit.service.FileStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.core.io.Resource;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class FileControllerCorsTest {

    @Test
    void downloadFileDoesNotAppendDuplicateWildcardCorsHeader() {
        StoredFile stored = StoredFile.builder()
                .id("ladder-test.jpg")
                .contentType("image/jpeg")
                .data(new byte[]{1, 2, 3, 4})
                .build();

        FileStorageService storage = new FileStorageService("target/test-uploads", null, Optional.empty(), null) {
            @Override
            public StoredFile getStoredFile(String fileName) {
                return "ladder-test.jpg".equals(fileName) ? stored : null;
            }
        };

        FileController controller = new FileController(storage);
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/files/ladder-test.jpg");
        request.addHeader("Origin", "https://share-it-ashen.vercel.app");

        ResponseEntity<Resource> response = controller.downloadFile("ladder-test.jpg", request);
        assertEquals(200, response.getStatusCode().value());

        // Spring Security CorsFilter owns Access-Control-Allow-Origin so FileController must never inject a duplicate "*" header
        List<String> acaoHeaders = response.getHeaders().get(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN);
        assertNull(acaoHeaders, "FileController must not set duplicate Access-Control-Allow-Origin header");
    }
}
