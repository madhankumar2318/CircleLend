package com.shareit.config;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;

@Configuration
public class CloudinaryConfig {

    private static final Logger log = LoggerFactory.getLogger(CloudinaryConfig.class);

    @Value("${cloudinary.cloud-name:${CLOUDINARY_CLOUD_NAME:}}")
    private String cloudName;

    @Value("${cloudinary.api-key:${CLOUDINARY_API_KEY:}}")
    private String apiKey;

    @Value("${cloudinary.api-secret:${CLOUDINARY_API_SECRET:}}")
    private String apiSecret;

    @Value("${cloudinary.url:${CLOUDINARY_URL:}}")
    private String cloudinaryUrl;

    @Bean
    public Cloudinary cloudinary() {
        if (StringUtils.hasText(cloudinaryUrl)) {
            String cleanUrl = cloudinaryUrl.trim();
            if (cleanUrl.startsWith("CLOUDINARY_URL=")) {
                cleanUrl = cleanUrl.substring("CLOUDINARY_URL=".length()).trim();
            }
            if (cleanUrl.startsWith("cloudinary://") && !cleanUrl.contains("<your_api_key>")) {
                log.info("☁️ Cloudinary cloud storage configured via CLOUDINARY_URL");
                Cloudinary c = new Cloudinary(cleanUrl);
                c.config.secure = true;
                return c;
            }
            log.warn("⚠️ CLOUDINARY_URL format looks invalid; checking individual Cloudinary variables.");
        }

        if (StringUtils.hasText(cloudName) && StringUtils.hasText(apiKey) && StringUtils.hasText(apiSecret)) {
            log.info("☁️ Cloudinary cloud storage configured for cloud: {}", cloudName.trim());
            return new Cloudinary(ObjectUtils.asMap(
                    "cloud_name", cloudName.trim(),
                    "api_key", apiKey.trim(),
                    "api_secret", apiSecret.trim(),
                    "secure", true
            ));
        }
        log.info("ℹ️ Cloudinary credentials not configured; using local/database storage fallback.");
        return null;
    }
}
