package com.shareit.repository;

import com.shareit.model.WishlistOffer;
import com.shareit.model.WishlistStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface WishlistOfferRepository extends JpaRepository<WishlistOffer, Long> {
    List<WishlistOffer> findByWishlistIdOrderByCreatedAtDesc(Long wishlistId);

    Optional<WishlistOffer> findByWishlistIdAndLenderId(Long wishlistId, Long lenderId);

    List<WishlistOffer> findByLinkedItemIdAndWishlistStatus(Long linkedItemId, WishlistStatus wishlistStatus);
}
