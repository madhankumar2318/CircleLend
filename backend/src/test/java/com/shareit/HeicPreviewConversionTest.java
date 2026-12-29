package com.shareit;

import com.cloudinary.Cloudinary;
import com.cloudinary.Uploader;
import com.shareit.repository.StoredFileRepository;
import com.shareit.service.ContentModerationService;
import com.shareit.service.FileStorageService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HeicPreviewConversionTest {

    @Test
    void isValidHeicHeader_acceptsIphoneFtypBrandsAndRejectsInvalidBytes() {
        FileStorageService service = new FileStorageService(
                System.getProperty("java.io.tmpdir"),
                mock(StoredFileRepository.class),
                Optional.empty(),
                mock(ContentModerationService.class)
        );

        byte[] heicHeader = new byte[] {
                0x00, 0x00, 0x00, 0x24,
                'f', 't', 'y', 'p',
                'h', 'e', 'i', 'c',
                0x00, 0x00, 0x00, 0x00
        };
        byte[] mif1Header = new byte[] {
                0x00, 0x00, 0x00, 0x34,
                'f', 't', 'y', 'p',
                'm', 'i', 'f', '1',
                0x00, 0x00, 0x00, 0x00
        };
        byte[] textBytes = "not-an-image".getBytes(StandardCharsets.UTF_8);

        assertTrue(service.isValidHeicHeader(heicHeader));
        assertTrue(service.isValidHeicHeader(mif1Header));
        assertFalse(service.isValidHeicHeader(textBytes));
    }

    @Test
    void convertHeicPreviewToJpeg_rejectsInvalidFilesAndMissingCloudinaryGracefully() {
        FileStorageService withoutCloud = new FileStorageService(
                System.getProperty("java.io.tmpdir"),
                mock(StoredFileRepository.class),
                Optional.empty(),
                mock(ContentModerationService.class)
        );

        MockMultipartFile emptyFile = new MockMultipartFile("file", "empty.heic", "image/heic", new byte[0]);
        assertThrows(IllegalArgumentException.class, () -> withoutCloud.convertHeicPreviewToJpeg(emptyFile));

        MockMultipartFile badFile = new MockMultipartFile(
                "file",
                "fake.heic",
                "image/heic",
                "hello world invalid bytes".getBytes(StandardCharsets.UTF_8)
        );
        assertThrows(IllegalArgumentException.class, () -> withoutCloud.convertHeicPreviewToJpeg(badFile));

        byte[] validHeic = new byte[] {
                0x00, 0x00, 0x00, 0x24,
                'f', 't', 'y', 'p',
                'h', 'e', 'i', 'c',
                0x00, 0x00, 0x00, 0x00
        };
        MockMultipartFile heicFile = new MockMultipartFile("file", "iphone.heic", "image/heic", validHeic);
        IllegalArgumentException noCloudEx = assertThrows(
                IllegalArgumentException.class,
                () -> withoutCloud.convertHeicPreviewToJpeg(heicFile)
        );
        assertTrue(noCloudEx.getMessage().toLowerCase().contains("unavailable"));
    }

    @Test
    void convertHeicPreviewToJpeg_validatesCloudinaryHostBeforeDownloading() throws Exception {
        Cloudinary cloudinary = mock(Cloudinary.class);
        Uploader uploader = mock(Uploader.class);
        when(cloudinary.uploader()).thenReturn(uploader);
        when(uploader.upload(any(byte[].class), anyMap())).thenReturn(
                java.util.Map.of(
                        "public_id", "shareit_temp_previews/test123",
                        "secure_url", "https://evil.example.com/test.jpg"
                )
        );

        FileStorageService service = new FileStorageService(
                System.getProperty("java.io.tmpdir"),
                mock(StoredFileRepository.class),
                Optional.of(cloudinary),
                mock(ContentModerationService.class)
        );

        byte[] validHeic = new byte[] {
                0x00, 0x00, 0x00, 0x24,
                'f', 't', 'y', 'p',
                'h', 'e', 'i', 'c',
                0x00, 0x00, 0x00, 0x00
        };
        MockMultipartFile heicFile = new MockMultipartFile("file", "iphone.heic", "image/heic", validHeic);

        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class,
                () -> service.convertHeicPreviewToJpeg(heicFile)
        );
        assertTrue(ex.getMessage().contains("Unexpected preview image host"));
        verify(uploader).destroy(eq("shareit_temp_previews/test123"), anyMap());
    }
}
