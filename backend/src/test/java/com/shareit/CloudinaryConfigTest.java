package com.shareit;

import com.cloudinary.Cloudinary;
import com.shareit.config.CloudinaryConfig;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CloudinaryConfigTest {

    @Test
    void whenCredentialsEmpty_returnsEmptyOptional() {
        CloudinaryConfig config = new CloudinaryConfig();
        Optional<Cloudinary> bean = config.cloudinary();
        assertFalse(bean.isPresent(), "Should be empty when credentials are not configured");
    }

    @Test
    void whenCredentialsProvided_returnsConfiguredCloudinary() {
        CloudinaryConfig config = new CloudinaryConfig();
        ReflectionTestUtils.setField(config, "cloudName", "demo-cloud-name");
        ReflectionTestUtils.setField(config, "apiKey", "000000000000000");
        ReflectionTestUtils.setField(config, "apiSecret", "dummy-test-api-secret-value");

        Optional<Cloudinary> bean = config.cloudinary();
        assertTrue(bean.isPresent(), "Should configure Cloudinary when credentials are provided");
    }

    @Test
    void whenCloudinaryUrlProvided_returnsConfiguredCloudinary() {
        CloudinaryConfig config = new CloudinaryConfig();
        ReflectionTestUtils.setField(config, "cloudinaryUrl", "cloudinary://000000000000000:dummy-test-api-secret-value@demo-cloud-name");

        Optional<Cloudinary> bean = config.cloudinary();
        assertTrue(bean.isPresent(), "Should configure Cloudinary when CLOUDINARY_URL is provided");
    }
}
