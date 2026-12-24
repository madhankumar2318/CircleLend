package com.shareit;

import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.ItemStatus;
import com.shareit.model.RequestStatus;
import com.shareit.model.User;
import com.shareit.repository.*;
import com.shareit.service.ContentModerationService;
import com.shareit.service.FileStorageService;
import com.shareit.service.ItemService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ItemDeletionTest {

    private ItemService createService(
            ItemRepository itemRepo,
            BorrowRequestRepository reqRepo,
            ReviewRepository reviewRepo,
            FavoriteItemRepository favRepo,
            ItemReportRepository reportRepo,
            FileStorageService fileStorageService
    ) {
        return new ItemService(
                itemRepo,
                mock(UserRepository.class),
                reqRepo,
                reviewRepo,
                favRepo,
                reportRepo,
                mock(ContentModerationService.class),
                fileStorageService
        );
    }

    @Test
    void deleteItem_blocksWhenBorrowedOrAcceptedBookingExists() {
        ItemRepository itemRepo = mock(ItemRepository.class);
        BorrowRequestRepository reqRepo = mock(BorrowRequestRepository.class);
        ItemService service = createService(
                itemRepo, reqRepo, mock(ReviewRepository.class),
                mock(FavoriteItemRepository.class), mock(ItemReportRepository.class), mock(FileStorageService.class)
        );

        User owner = User.builder().id(1L).email("owner@example.com").build();
        Item item = Item.builder().id(10L).title("Drill").owner(owner).status(ItemStatus.AVAILABLE).build();
        when(itemRepo.findById(10L)).thenReturn(Optional.of(item));
        when(reqRepo.findByItemIdAndStatus(10L, RequestStatus.ACCEPTED))
                .thenReturn(List.of(BorrowRequest.builder().id(55L).status(RequestStatus.ACCEPTED).build()));

        assertThrows(IllegalArgumentException.class, () -> service.deleteItem(10L, "owner@example.com"));
        verify(itemRepo, never()).delete(any(Item.class));
    }

    @Test
    void deleteItem_archivesAsUnavailableWhenReturnedHistoryExists() {
        ItemRepository itemRepo = mock(ItemRepository.class);
        BorrowRequestRepository reqRepo = mock(BorrowRequestRepository.class);
        ReviewRepository reviewRepo = mock(ReviewRepository.class);
        FavoriteItemRepository favRepo = mock(FavoriteItemRepository.class);
        ItemService service = createService(
                itemRepo, reqRepo, reviewRepo, favRepo, mock(ItemReportRepository.class), mock(FileStorageService.class)
        );

        User owner = User.builder().id(1L).email("owner@example.com").build();
        Item item = Item.builder().id(10L).title("Drill").owner(owner).status(ItemStatus.AVAILABLE).build();
        BorrowRequest pendingReq = BorrowRequest.builder().id(70L).status(RequestStatus.PENDING).build();
        BorrowRequest returnedReq = BorrowRequest.builder().id(71L).status(RequestStatus.RETURNED).build();

        when(itemRepo.findById(10L)).thenReturn(Optional.of(item));
        when(reqRepo.findByItemIdAndStatus(10L, RequestStatus.ACCEPTED)).thenReturn(List.of());
        when(reqRepo.findByItemId(10L)).thenReturn(List.of(pendingReq, returnedReq));
        when(reviewRepo.countReviewsByItemId(10L)).thenReturn(0L);

        service.deleteItem(10L, "owner@example.com");

        assertEquals(ItemStatus.UNAVAILABLE, item.getStatus());
        assertEquals(RequestStatus.CANCELLED, pendingReq.getStatus());
        verify(favRepo).deleteByItemId(10L);
        verify(itemRepo).save(item);
        verify(itemRepo, never()).delete(any(Item.class));
    }

    @Test
    void deleteItem_deletesCompletelyWhenNoHistoryExists() {
        ItemRepository itemRepo = mock(ItemRepository.class);
        BorrowRequestRepository reqRepo = mock(BorrowRequestRepository.class);
        ReviewRepository reviewRepo = mock(ReviewRepository.class);
        FavoriteItemRepository favRepo = mock(FavoriteItemRepository.class);
        ItemReportRepository reportRepo = mock(ItemReportRepository.class);
        FileStorageService fileService = mock(FileStorageService.class);
        ItemService service = createService(itemRepo, reqRepo, reviewRepo, favRepo, reportRepo, fileService);

        User owner = User.builder().id(1L).email("owner@example.com").build();
        Item item = Item.builder().id(10L).title("Drill").imageUrl("https://example.com/a.jpg").owner(owner).status(ItemStatus.AVAILABLE).build();

        when(itemRepo.findById(10L)).thenReturn(Optional.of(item));
        when(reqRepo.findByItemIdAndStatus(10L, RequestStatus.ACCEPTED)).thenReturn(List.of());
        when(reqRepo.findByItemId(10L)).thenReturn(List.of());
        when(reviewRepo.countReviewsByItemId(10L)).thenReturn(0L);

        assertThrows(AccessDeniedException.class, () -> service.deleteItem(10L, "other@example.com"));

        service.deleteItem(10L, "owner@example.com");

        verify(favRepo).deleteByItemId(10L);
        verify(reportRepo).deleteByItemId(10L);
        verify(fileService).deleteFileByUrl("https://example.com/a.jpg");
        verify(itemRepo).delete(item);
    }
}
