package com.shareit;

import com.cloudinary.Cloudinary;
import com.shareit.config.CloudinaryConfig;
import com.shareit.repository.StoredFileRepository;
import com.shareit.service.ContentModerationService;
import com.shareit.service.FileStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.util.TestPropertyValues;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

class CloudinaryConfigTest {

    @Test
    void whenCredentialsEmpty_returnsNull() {
        CloudinaryConfig config = new CloudinaryConfig();
        Cloudinary bean = config.cloudinary();
        assertNull(bean, "Should be null when credentials are not configured");
    }

    @Test
    void whenCredentialsProvided_returnsConfiguredCloudinary() {
        CloudinaryConfig config = new CloudinaryConfig();
        ReflectionTestUtils.setField(config, "cloudName", "demo-cloud-name");
        ReflectionTestUtils.setField(config, "apiKey", "000000000000000");
        ReflectionTestUtils.setField(config, "apiSecret", "dummy-test-api-secret-value");

        Cloudinary bean = config.cloudinary();
        assertNotNull(bean, "Should configure Cloudinary when credentials are provided");
        assertTrue(bean.config.secure);
    }

    @Test
    void whenCloudinaryUrlProvided_returnsConfiguredCloudinary() {
        CloudinaryConfig config = new CloudinaryConfig();
        ReflectionTestUtils.setField(config, "cloudinaryUrl", "cloudinary://000000000000000:dummy-test-api-secret-value@demo-cloud-name");

        Cloudinary bean = config.cloudinary();
        assertNotNull(bean, "Should configure Cloudinary when CLOUDINARY_URL is provided");
        assertTrue(bean.config.secure);
    }

    @Test
    void springContextInjectsCloudinaryIntoFileStorageServiceWhenConfigured() {
        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext()) {
            TestPropertyValues.of(
                    "cloudinary.url=cloudinary://000000000000000:dummy-test-api-secret-value@demo-cloud-name"
            ).applyTo(ctx);
            ctx.registerBean(StoredFileRepository.class, () -> mock(StoredFileRepository.class));
            ctx.registerBean(ContentModerationService.class, () -> mock(ContentModerationService.class));
            ctx.register(CloudinaryConfig.class, FileStorageService.class);
            ctx.refresh();

            FileStorageService service = ctx.getBean(FileStorageService.class);
            assertTrue(service.isCloudinaryConfigured(), "Spring must inject non-null Cloudinary bean into FileStorageService");
        }
    }

    @Test
    void springContextAllowsMissingCloudinaryWithDatabaseFallback() {
        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext()) {
            ctx.registerBean(StoredFileRepository.class, () -> mock(StoredFileRepository.class));
            ctx.registerBean(ContentModerationService.class, () -> mock(ContentModerationService.class));
            ctx.register(CloudinaryConfig.class, FileStorageService.class);
            ctx.refresh();

            FileStorageService service = ctx.getBean(FileStorageService.class);
            assertFalse(service.isCloudinaryConfigured(), "Cloudinary should cleanly stay disabled when env vars are unset");
        }
    }
}
