package com.shareit;

import com.shareit.dto.ItemResponseDto;
import com.shareit.dto.ReviewResponseDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.ItemStatus;
import com.shareit.model.Review;
import com.shareit.model.Role;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.FavoriteItemRepository;
import com.shareit.repository.ItemReportRepository;
import com.shareit.repository.ItemRepository;
import com.shareit.repository.ReviewRepository;
import com.shareit.repository.UserRepository;
import com.shareit.service.ContentModerationService;
import com.shareit.service.FileStorageService;
import com.shareit.service.ItemService;
import com.shareit.service.ReviewService;
import com.shareit.util.ImageUrlNormalizer;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AvatarExposeMappingTest {

    @Test
    void imageUrlNormalizer_handlesValidLegacyAndUnsafeUrls() {
        assertEquals(
                "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg",
                ImageUrlNormalizer.normalize("https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg")
        );
        assertEquals(
                "https://circlelend.onrender.com/api/files/avatar.png",
                ImageUrlNormalizer.normalize("/api/files/avatar.png")
        );
        assertEquals(
                "https://circlelend.onrender.com/api/files/avatar.png",
                ImageUrlNormalizer.normalize("http://localhost:8080/api/files/avatar.png")
        );
        assertNull(ImageUrlNormalizer.normalize("javascript:alert(1)"));
        assertNull(ImageUrlNormalizer.normalize("   "));
        assertNull(ImageUrlNormalizer.normalize(null));
    }

    @Test
    void itemService_exposesOwnerAvatarWhenSetAndNullWhenAbsent() {
        ItemRepository itemRepository = mock(ItemRepository.class);
        ItemService itemService = new ItemService(
                itemRepository,
                mock(UserRepository.class),
                mock(BorrowRequestRepository.class),
                mock(ReviewRepository.class),
                mock(FavoriteItemRepository.class),
                mock(ItemReportRepository.class),
                mock(ContentModerationService.class),
                mock(FileStorageService.class)
        );

        User ownerWithAvatar = User.builder()
                .id(1L)
                .fullName("Madhan Kumar")
                .email("madhan@example.com")
                .phone("9876543210")
                .avatarUrl("https://res.cloudinary.com/demo/image/upload/v1/madhan.jpg")
                .role(Role.USER)
                .build();
        Item itemWithOwnerAvatar = Item.builder()
                .id(10L)
                .title("DSLR Camera")
                .category("Electronics")
                .status(ItemStatus.AVAILABLE)
                .owner(ownerWithAvatar)
                .build();

        User ownerWithoutAvatar = User.builder()
                .id(2L)
                .fullName("Riya Sharma")
                .email("riya@example.com")
                .phone("9876500000")
                .role(Role.USER)
                .build();
        Item itemWithoutOwnerAvatar = Item.builder()
                .id(11L)
                .title("Tripod")
                .category("Electronics")
                .status(ItemStatus.AVAILABLE)
                .owner(ownerWithoutAvatar)
                .build();

        when(itemRepository.findById(10L)).thenReturn(Optional.of(itemWithOwnerAvatar));
        when(itemRepository.findById(11L)).thenReturn(Optional.of(itemWithoutOwnerAvatar));

        ItemResponseDto withAvatarDto = itemService.getItemById(10L);
        assertEquals("https://res.cloudinary.com/demo/image/upload/v1/madhan.jpg", withAvatarDto.getOwnerAvatarUrl());

        ItemResponseDto withoutAvatarDto = itemService.getItemById(11L);
        assertNull(withoutAvatarDto.getOwnerAvatarUrl());
    }

    @Test
    void reviewService_exposesReviewerAvatarWhenSet() {
        ReviewRepository reviewRepository = mock(ReviewRepository.class);
        ReviewService reviewService = new ReviewService(
                reviewRepository,
                mock(BorrowRequestRepository.class),
                mock(UserRepository.class)
        );

        User reviewer = User.builder()
                .id(3L)
                .fullName("Alex")
                .email("alex@example.com")
                .avatarUrl("https://res.cloudinary.com/demo/image/upload/v1/alex.jpg")
                .role(Role.USER)
                .build();
        BorrowRequest borrowRequest = new BorrowRequest();
        borrowRequest.setId(50L);
        Item item = Item.builder()
                .id(10L)
                .title("DSLR Camera")
                .category("Electronics")
                .owner(reviewer)
                .build();

        Review review = Review.builder()
                .id(100L)
                .borrowRequest(borrowRequest)
                .item(item)
                .reviewer(reviewer)
                .rating(5)
                .comment("Works smoothly")
                .build();

        when(reviewRepository.findByItemIdOrderByCreatedAtDesc(10L)).thenReturn(List.of(review));

        List<ReviewResponseDto> reviews = reviewService.getReviewsByItem(10L);
        assertEquals(1, reviews.size());
        assertEquals("https://res.cloudinary.com/demo/image/upload/v1/alex.jpg", reviews.get(0).getReviewerAvatarUrl());
    }
}
