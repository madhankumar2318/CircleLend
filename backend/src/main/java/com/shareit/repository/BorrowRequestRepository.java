package com.shareit.repository;

import com.shareit.model.BorrowRequest;
import com.shareit.model.RequestStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface BorrowRequestRepository extends JpaRepository<BorrowRequest, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM BorrowRequest r WHERE r.id = :id")
    Optional<BorrowRequest> findWithLockById(@Param("id") Long id);

    // Requests made by a user (borrower view)
    List<BorrowRequest> findByBorrowerIdOrderByCreatedAtDesc(Long borrowerId);

    // Requests received for an owner's items (lender view)
    @Query("SELECT r FROM BorrowRequest r WHERE r.item.owner.id = :ownerId ORDER BY r.createdAt DESC")
    List<BorrowRequest> findByOwnerId(@Param("ownerId") Long ownerId);

    // Requests for a specific item
    List<BorrowRequest> findByItemId(Long itemId);

    // Requests by item and specific status
    List<BorrowRequest> findByItemIdAndStatus(Long itemId, RequestStatus status);

    // All returned requests where user was the borrower (completed returns history)
    @Query("SELECT r FROM BorrowRequest r WHERE r.borrower.id = :borrowerId AND r.status = 'RETURNED'")
    List<BorrowRequest> findCompletedReturnsByBorrowerId(@Param("borrowerId") Long borrowerId);

    // All returned requests where user was the item owner (completed lends history)
    @Query("SELECT r FROM BorrowRequest r WHERE r.item.owner.id = :ownerId AND r.status = 'RETURNED'")
    List<BorrowRequest> findCompletedLendsByOwnerId(@Param("ownerId") Long ownerId);

    // Find conflicting approved/active bookings for date overlap check (with optional excludeId)
    @Query("SELECT r FROM BorrowRequest r WHERE r.item.id = :itemId " +
           "AND (:excludeId IS NULL OR r.id != :excludeId) " +
           "AND r.status = 'ACCEPTED' " +
           "AND r.returnedAt IS NULL " +
           "AND (:startDate <= r.endDate AND :endDate >= r.startDate)")
    List<BorrowRequest> findConflictingAcceptedRequests(
            @Param("itemId") Long itemId,
            @Param("excludeId") Long excludeId,
            @Param("startDate") java.time.LocalDate startDate,
            @Param("endDate") java.time.LocalDate endDate);

    default List<BorrowRequest> findConflictingAcceptedRequests(Long itemId, java.time.LocalDate startDate, java.time.LocalDate endDate) {
        return findConflictingAcceptedRequests(itemId, null, startDate, endDate);
    }

    // Active accepted requests due on or before target date that have not been returned yet
    @Query("SELECT r FROM BorrowRequest r WHERE r.status = 'ACCEPTED' AND r.handoverAt IS NOT NULL AND r.returnedAt IS NULL AND r.endDate <= :maxDate")
    List<BorrowRequest> findActiveRequestsDueSoon(@Param("maxDate") java.time.LocalDate maxDate);

    // Check if user has any active ongoing borrows or lends
    @Query("SELECT CASE WHEN COUNT(r) > 0 THEN true ELSE false END FROM BorrowRequest r WHERE (r.borrower.id = :userId OR r.item.owner.id = :userId) AND r.status = 'ACCEPTED' AND r.returnedAt IS NULL")
    boolean hasActiveBorrowedItems(@Param("userId") Long userId);
}
