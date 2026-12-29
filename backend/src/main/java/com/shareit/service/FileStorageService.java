package com.shareit.service;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.shareit.model.StoredFile;
import com.shareit.repository.StoredFileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);
    private final Path fileStorageLocation;
    private final StoredFileRepository storedFileRepository;
    private final Cloudinary cloudinary;
    private final ContentModerationService contentModerationService;
    private static final List<String> ALLOWED_EXTENSIONS = Arrays.asList("jpg", "jpeg", "png", "webp");

    @Autowired
    public FileStorageService(@Value("${file.upload-dir:uploads}") String uploadDir,
                              StoredFileRepository storedFileRepository,
                              ObjectProvider<Cloudinary> cloudinaryProvider,
                              ContentModerationService contentModerationService) {
        this(
                uploadDir,
                storedFileRepository,
                Optional.ofNullable(cloudinaryProvider != null ? cloudinaryProvider.getIfAvailable() : null),
                contentModerationService
        );
    }

    public FileStorageService(String uploadDir,
                              StoredFileRepository storedFileRepository,
                              Optional<Cloudinary> cloudinaryOptional,
                              ContentModerationService contentModerationService) {
        this.storedFileRepository = storedFileRepository;
        this.cloudinary = cloudinaryOptional != null ? cloudinaryOptional.orElse(null) : null;
        this.contentModerationService = contentModerationService;
        this.fileStorageLocation = Paths.get(uploadDir).toAbsolutePath().normalize();
        log.info("📦 FileStorageService initialized (Cloudinary active: {})", this.cloudinary != null);

        try {
            Files.createDirectories(this.fileStorageLocation);
        } catch (Exception ex) {
            // Ignore if directory creation fails on read-only/ephemeral container
        }
    }

    public boolean isCloudinaryConfigured() {
        return this.cloudinary != null;
    }

    @Transactional
    public String storeFile(MultipartFile file) {
        if (file.isEmpty()) {
            throw new IllegalArgumentException("Cannot upload an empty file");
        }

        String originalFilename = StringUtils.cleanPath(file.getOriginalFilename());
        int dotIndex = originalFilename.lastIndexOf('.');
        final String extension = dotIndex > 0
                ? originalFilename.substring(dotIndex + 1).toLowerCase()
                : "";

        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("Only images (jpg, jpeg, png, webp) are permitted. Received: " + extension);
        }

        // ── Magic Bytes Binary Inspection ────────────────────────────────────
        // Reads the leading magic bytes of the uploaded file to verify it is
        // a genuine JPEG, PNG, or WEBP image without relying on Java ImageIO
        // (which fails on webp or standard mobile camera profiles).
        byte[] fileBytes;
        try {
            fileBytes = file.getBytes();
            if (!isValidImageHeader(fileBytes)) {
                throw new IllegalArgumentException(
                        "File validation failed: The uploaded file is not a valid or readable image. Disguised files are rejected.");
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalArgumentException("File validation error: Could not read the uploaded file for safety inspection.");
        }
        // ─────────────────────────────────────────────────────────────────────

        // ── Automated AI Image Safety Check (Before Cloud/DB Persistence) ────
        String mimeType = detectImageMimeType(fileBytes, extension);
        contentModerationService.moderateImageBytes(fileBytes, mimeType);
        // ─────────────────────────────────────────────────────────────────────

        // ── Cloudinary Cloud Storage Upload (with Strict Timeout & Graceful DB Fallback) ──
        // When Cloudinary credentials are provided, attempts upload to Cloudinary CDN.
        // Protected by a strict 10-second timeout: if Cloudinary hangs, is rate-limited,
        // or credentials fail, we immediately fall back to Neon PostgreSQL database storage
        // so the user's item listing is NEVER blocked or hung.
        if (this.cloudinary != null) {
            try {
                java.util.concurrent.CompletableFuture<String> cloudUploadFuture =
                        java.util.concurrent.CompletableFuture.supplyAsync(() -> {
                            try {
                                @SuppressWarnings("unchecked")
                                Map<String, Object> uploadResult = (Map<String, Object>) this.cloudinary.uploader().upload(
                                        fileBytes,
                                        ObjectUtils.asMap(
                                                "folder", "shareit_items",
                                                "filename", "upload." + extension,
                                                "resource_type", "image"
                                        )
                                );
                                String secureUrl = (String) uploadResult.get("secure_url");
                                return StringUtils.hasText(secureUrl) ? secureUrl : null;
                            } catch (Exception ex) {
                                log.warn("⚠️ Cloudinary upload call failed: {}", ex.getMessage());
                                return null;
                            }
                        });

                String secureUrl = cloudUploadFuture.get(10, java.util.concurrent.TimeUnit.SECONDS);
                if (StringUtils.hasText(secureUrl)) {
                    log.info("☁️ Image uploaded to Cloudinary CDN successfully: {}", secureUrl);
                    return secureUrl;
                }
            } catch (java.util.concurrent.TimeoutException te) {
                log.warn("⏱️ Cloudinary upload timed out after 10 seconds. Seamlessly falling back to Neon PostgreSQL storage.");
            } catch (Exception ex) {
                log.warn("⚠️ Cloudinary upload encountered error ({}). Seamlessly falling back to Neon PostgreSQL storage.", ex.getMessage());
            }
        }
        // ─────────────────────────────────────────────────────────────────────

        // Fallback: Generate collision-proof file name and store in PostgreSQL
        String fileName = UUID.randomUUID().toString() + "." + extension;

        try {
            // 1. Permanently store into Neon PostgreSQL Database
            StoredFile storedFile = StoredFile.builder()
                    .id(fileName)
                    .originalName(originalFilename)
                    .contentType(file.getContentType())
                    .data(fileBytes)
                    .build();
            storedFileRepository.save(storedFile);

            // 2. Also keep a local copy if writable
            try {
                Path targetLocation = this.fileStorageLocation.resolve(fileName);
                Files.copy(new ByteArrayInputStream(fileBytes), targetLocation, StandardCopyOption.REPLACE_EXISTING);
            } catch (Exception ignored) {
            }

            log.info("💾 Image saved directly to Neon database storage with filename: {}", fileName);
            return fileName;
        } catch (Exception ex) {
            log.error("❌ Failed to store file: {}", ex.getMessage(), ex);
            throw new RuntimeException("Could not store file " + fileName + ". Please try again!", ex);
        }
    }

    @Transactional
    public void deleteFileByUrl(String fileUrl) {
        if (!StringUtils.hasText(fileUrl)) {
            return;
        }
        try {
            // Delete from Neon PostgreSQL / local storage if stored as /api/files/<id>
            int filesIdx = fileUrl.indexOf("/api/files/");
            if (filesIdx >= 0) {
                String rawName = fileUrl.substring(filesIdx + "/api/files/".length());
                int qIdx = rawName.indexOf('?');
                if (qIdx >= 0) rawName = rawName.substring(0, qIdx);
                String fileName = StringUtils.cleanPath(rawName.trim());
                if (!fileName.isBlank() && fileName.matches("^[a-zA-Z0-9._-]+$") && !fileName.contains("..")) {
                    storedFileRepository.deleteById(fileName);
                    try {
                        Path target = this.fileStorageLocation.resolve(fileName).normalize();
                        if (target.startsWith(this.fileStorageLocation)) {
                            Files.deleteIfExists(target);
                        }
                    } catch (Exception ignored) {
                    }
                }
                return;
            }
            // Delete from Cloudinary if hosted in shareit_items folder
            if (this.cloudinary != null && fileUrl.contains("cloudinary.com") && fileUrl.contains("shareit_items/")) {
                int folderIdx = fileUrl.indexOf("shareit_items/");
                String afterFolder = fileUrl.substring(folderIdx);
                int dotIdx = afterFolder.lastIndexOf('.');
                String publicId = dotIdx > 0 ? afterFolder.substring(0, dotIdx) : afterFolder;
                this.cloudinary.uploader().destroy(publicId, ObjectUtils.emptyMap());
            }
        } catch (Exception ex) {
            log.warn("Could not clean up rejected file {}: {}", fileUrl, ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public StoredFile getStoredFile(String fileName) {
        return storedFileRepository.findById(fileName).orElse(null);
    }

    @Transactional(readOnly = true)
    public Resource loadFileAsResource(String fileName) {
        // First check permanent database
        Optional<StoredFile> dbFile = storedFileRepository.findById(fileName);
        if (dbFile.isPresent()) {
            return new ByteArrayResource(dbFile.get().getData()) {
                @Override
                public String getFilename() {
                    return fileName;
                }
            };
        }

        // Fallback to disk
        try {
            Path filePath = this.fileStorageLocation.resolve(fileName).normalize();
            if (!filePath.startsWith(this.fileStorageLocation)) {
                throw new SecurityException("Directory traversal attempt detected: " + fileName);
            }
            Resource resource = new UrlResource(filePath.toUri());
            if (resource.exists() && resource.isReadable()) {
                return resource;
            } else {
                throw new IllegalArgumentException("File not found: " + fileName);
            }
        } catch (MalformedURLException ex) {
            throw new IllegalArgumentException("File not found: " + fileName, ex);
        }
    }
    private String detectImageMimeType(byte[] data, String fallbackExtension) {
        if (data != null && data.length >= 12) {
            if ((data[0] & 0xFF) == 0xFF && (data[1] & 0xFF) == 0xD8) {
                return "image/jpeg";
            }
            if ((data[0] & 0xFF) == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47) {
                return "image/png";
            }
            if (data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F' &&
                data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P') {
                return "image/webp";
            }
        }
        return "png".equals(fallbackExtension) ? "image/png" : ("webp".equals(fallbackExtension) ? "image/webp" : "image/jpeg");
    }

    /**
     * Converts an iPhone HEIC/HEIF image into JPEG preview bytes using Cloudinary so
     * browsers without native HEIC decoders can still preview and crop the image before saving.
     */
    public byte[] convertHeicPreviewToJpeg(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Cannot convert an empty image file.");
        }

        byte[] fileBytes;
        try {
            fileBytes = file.getBytes();
        } catch (Exception ex) {
            throw new IllegalArgumentException("Could not read the uploaded image file for conversion.");
        }

        if (fileBytes.length > 10 * 1024 * 1024) {
            throw new IllegalArgumentException("Image size must be 10MB or less.");
        }

        if (!isValidHeicHeader(fileBytes) && !isValidImageHeader(fileBytes)) {
            throw new IllegalArgumentException("Only valid HEIC, HEIF, JPEG, PNG, or WEBP photos can be converted.");
        }

        if (this.cloudinary == null) {
            throw new IllegalArgumentException("Cloud image conversion is unavailable right now. Please try a JPG or PNG photo.");
        }

        String publicId = null;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> uploadResult = (Map<String, Object>) this.cloudinary.uploader().upload(
                    fileBytes,
                    ObjectUtils.asMap(
                            "folder", "shareit_temp_previews",
                            "resource_type", "image",
                            "format", "jpg",
                            "quality", "auto:good"
                    )
            );
            publicId = (String) uploadResult.get("public_id");
            String secureUrl = (String) uploadResult.get("secure_url");
            if (!StringUtils.hasText(secureUrl)) {
                throw new IllegalArgumentException("Could not convert this iPhone HEIC photo. Please try a JPG/PNG photo.");
            }

            java.net.URI uri = java.net.URI.create(secureUrl);
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
            if (!"https".equalsIgnoreCase(uri.getScheme())
                    || (!host.equals("res.cloudinary.com") && !host.endsWith(".cloudinary.com"))) {
                throw new IllegalArgumentException("Unexpected preview image host.");
            }

            java.net.http.HttpClient httpClient = java.net.http.HttpClient.newBuilder()
                    .connectTimeout(java.time.Duration.ofSeconds(10))
                    .build();
            java.net.http.HttpRequest httpRequest = java.net.http.HttpRequest.newBuilder(uri)
                    .timeout(java.time.Duration.ofSeconds(15))
                    .GET()
                    .build();
            java.net.http.HttpResponse<byte[]> response = httpClient.send(
                    httpRequest,
                    java.net.http.HttpResponse.BodyHandlers.ofByteArray()
            );

            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IllegalArgumentException("Failed to fetch converted JPEG preview.");
            }

            byte[] jpegBytes = response.body();
            if (!isValidImageHeader(jpegBytes)) {
                throw new IllegalArgumentException("Converted preview image was invalid.");
            }
            return jpegBytes;
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("HEIC Cloudinary preview conversion failed: {}", ex.getMessage());
            throw new IllegalArgumentException("Could not convert this iPhone HEIC photo right now. Please try a JPG/PNG photo.");
        } finally {
            if (publicId != null) {
                try {
                    this.cloudinary.uploader().destroy(publicId, ObjectUtils.asMap("resource_type", "image"));
                } catch (Exception cleanupEx) {
                    log.warn("Could not delete temporary HEIC preview {}: {}", publicId, cleanupEx.getMessage());
                }
            }
        }
    }

    public boolean isValidHeicHeader(byte[] data) {
        if (data == null || data.length < 12) {
            return false;
        }
        if (data[4] != 'f' || data[5] != 't' || data[6] != 'y' || data[7] != 'p') {
            return false;
        }
        String brand = new String(data, 8, 4, java.nio.charset.StandardCharsets.US_ASCII).toLowerCase();
        return brand.equals("heic")
                || brand.equals("heix")
                || brand.equals("hevc")
                || brand.equals("hevx")
                || brand.equals("mif1")
                || brand.equals("msf1")
                || brand.equals("heis")
                || brand.equals("heim")
                || brand.equals("hevm")
                || brand.equals("hevs");
    }

    private boolean isValidImageHeader(byte[] data) {
        if (data == null || data.length < 12) {
            return false;
        }
        // 1. JPEG: starts with SOI marker FF D8
        if ((data[0] & 0xFF) == 0xFF && (data[1] & 0xFF) == 0xD8) {
            return true;
        }
        // 2. PNG: starts with 89 50 4E 47 0D 0A 1A 0A
        if ((data[0] & 0xFF) == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47) {
            return true;
        }
        // 3. WEBP: starts with "RIFF" and has "WEBP" at offset 8
        if (data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F' &&
            data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P') {
            return true;
        }
        // Fallback: check ImageIO
        try {
            return javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(data)) != null;
        } catch (Exception e) {
            return false;
        }
    }
}
