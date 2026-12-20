package com.shareit.repository;

import com.shareit.model.WishlistOfferMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface WishlistOfferMessageRepository extends JpaRepository<WishlistOfferMessage, Long> {
    List<WishlistOfferMessage> findByOfferIdOrderByCreatedAtAsc(Long offerId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM WishlistOfferMessage m WHERE m.offer.id IN (SELECT o.id FROM WishlistOffer o WHERE o.wishlist.id = :wishlistId)")
    void deleteAllByWishlistId(@Param("wishlistId") Long wishlistId);
}
