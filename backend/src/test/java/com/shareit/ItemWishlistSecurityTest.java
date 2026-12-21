package com.shareit;

import com.shareit.dto.UserTrustDto;
import com.shareit.dto.WishlistOfferDto;
import com.shareit.dto.WishlistResponseDto;
import com.shareit.model.*;
import com.shareit.repository.*;
import com.shareit.service.ContentModerationService;
import com.shareit.service.ItemWishlistService;
import com.shareit.service.NotificationService;
import com.shareit.service.UserTrustService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.lang.reflect.Proxy;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class ItemWishlistSecurityTest {

    private User makeUser(Long id, String name, String email) {
        return User.builder()
                .id(id)
                .fullName(name)
                .email(email)
                .phone("98765" + id + "0000")
                .build();
    }

    private ItemWishlistService buildService(
            Map<Long, ItemWishlist> wishlists,
            Map<Long, WishlistOffer> offers,
            Map<Long, Item> items,
            Map<String, User> users) {

        long[] seq = {100L};

        ItemWishlistRepository wishlistRepo = (ItemWishlistRepository) Proxy.newProxyInstance(
                ItemWishlistRepository.class.getClassLoader(),
                new Class<?>[]{ItemWishlistRepository.class},
                (p, m, a) -> {
                    switch (m.getName()) {
                        case "findById":
                            return Optional.ofNullable(wishlists.get(a[0]));
                        case "save": {
                            ItemWishlist w = (ItemWishlist) a[0];
                            if (w.getId() == null) w.setId(++seq[0]);
                            wishlists.put(w.getId(), w);
                            return w;
                        }
                        case "findAll": {
                            // Basic simulation filtering by status=OPEN for Spec calls
                            return wishlists.values().stream()
                                    .filter(w -> w.getStatus() == WishlistStatus.OPEN)
                                    .toList();
                        }
                        case "findByUserIdOrderByCreatedAtDesc": {
                            Long uid = (Long) a[0];
                            return wishlists.values().stream()
                                    .filter(w -> w.getUser().getId().equals(uid))
                                    .toList();
                        }
                        case "delete": {
                            ItemWishlist w = (ItemWishlist) a[0];
                            wishlists.remove(w.getId());
                            return null;
                        }
                        default:
                            return null;
                    }
                }
        );

        WishlistOfferRepository offerRepo = (WishlistOfferRepository) Proxy.newProxyInstance(
                WishlistOfferRepository.class.getClassLoader(),
                new Class<?>[]{WishlistOfferRepository.class},
                (p, m, a) -> {
                    switch (m.getName()) {
                        case "findById":
                            return Optional.ofNullable(offers.get(a[0]));
                        case "save": {
                            WishlistOffer o = (WishlistOffer) a[0];
                            if (o.getId() == null) o.setId(++seq[0]);
                            if (o.getWishlist() != null && !o.getWishlist().getOffers().contains(o)) {
                                o.getWishlist().getOffers().add(o);
                            }
                            offers.put(o.getId(), o);
                            return o;
                        }
                        case "findByWishlistIdAndLenderId": {
                            Long wid = (Long) a[0];
                            Long lid = (Long) a[1];
                            return offers.values().stream()
                                    .filter(o -> o.getWishlist().getId().equals(wid) && o.getLender().getId().equals(lid))
                                    .findFirst();
                        }
                        case "findByLinkedItemIdAndWishlistStatus": {
                            Long iid = (Long) a[0];
                            WishlistStatus st = (WishlistStatus) a[1];
                            return offers.values().stream()
                                    .filter(o -> Objects.equals(iid, o.getLinkedItemId()) && o.getWishlist().getStatus() == st)
                                    .toList();
                        }
                        default:
                            return null;
                    }
                }
        );

        List<Long> offerMessageWishlistIds = new ArrayList<>();
        WishlistOfferMessageRepository msgRepo = (WishlistOfferMessageRepository) Proxy.newProxyInstance(
                WishlistOfferMessageRepository.class.getClassLoader(),
                new Class<?>[]{WishlistOfferMessageRepository.class},
                (p, m, a) -> {
                    if ("save".equals(m.getName())) {
                        WishlistOfferMessage msg = (WishlistOfferMessage) a[0];
                        if (msg.getOffer() != null && msg.getOffer().getWishlist() != null) {
                            offerMessageWishlistIds.add(msg.getOffer().getWishlist().getId());
                        }
                        return msg;
                    }
                    if ("deleteAllByWishlistId".equals(m.getName())) {
                        Long wid = (Long) a[0];
                        offerMessageWishlistIds.removeIf(id -> Objects.equals(id, wid));
                        return null;
                    }
                    return List.of();
                }
        );

        ItemRepository itemRepo = (ItemRepository) Proxy.newProxyInstance(
                ItemRepository.class.getClassLoader(),
                new Class<?>[]{ItemRepository.class},
                (p, m, a) -> {
                    if ("findById".equals(m.getName())) return Optional.ofNullable(items.get(a[0]));
                    return null;
                }
        );

        UserRepository userRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (p, m, a) -> {
                    if ("findByEmail".equals(m.getName())) return Optional.ofNullable(users.get(a[0]));
                    return null;
                }
        );

        NotificationRepository notifRepo = (NotificationRepository) Proxy.newProxyInstance(
                NotificationRepository.class.getClassLoader(),
                new Class<?>[]{NotificationRepository.class},
                (p, m, a) -> null
        );
        NotificationService notifService = new NotificationService(notifRepo, userRepo) {
            @Override
            public void sendNotification(User recipient, String title, String message, String type, String actionUrl) {}
        };
        ContentModerationService modService = new ContentModerationService(new ObjectMapper(), "") {
            @Override
            public void moderateText(String... texts) {}
        };
        BorrowRequestRepository brRepo = (BorrowRequestRepository) Proxy.newProxyInstance(
                BorrowRequestRepository.class.getClassLoader(),
                new Class<?>[]{BorrowRequestRepository.class},
                (p, m, a) -> List.of()
        );
        ReviewRepository reviewRepo = (ReviewRepository) Proxy.newProxyInstance(
                ReviewRepository.class.getClassLoader(),
                new Class<?>[]{ReviewRepository.class},
                (p, m, a) -> List.of()
        );
        UserTrustService trustService = new UserTrustService(userRepo, brRepo, reviewRepo, itemRepo) {
            @Override
            public UserTrustDto getTrustScore(Long userId) {
                return UserTrustDto.builder()
                        .userId(userId)
                        .trustTier("GOLD_BORROWER")
                        .tierLabel("Gold Borrower")
                        .trustScore(92)
                        .itemsLentCount(3)
                        .completedReturns(3)
                        .onTimeRate(100)
                        .build();
            }
        };

        return new ItemWishlistService(wishlistRepo, offerRepo, msgRepo, itemRepo, userRepo, notifService, modService, trustService);
    }

    @Test
    void protectsPrivateOffersAndAreaFromStrangers() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User helper = makeUser(2L, "Helper", "helper@example.com");
        User stranger = makeUser(3L, "Stranger", "stranger@example.com");

        Item ladder = Item.builder().id(10L).title("Aluminum Ladder").category("Home & Kitchen").dailyRate(25.0).securityDeposit(200.0).status(ItemStatus.AVAILABLE).owner(helper).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(50L).title("Ladder").description("Need tall ladder").category("Home & Kitchen").urgency("Urgently Today")
                .location("45/2 Secret Street, Musiri, Tiruchirappalli, Tamil Nadu, (621211)")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu").pincode("621211")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(50L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(10L, ladder));
        Map<String, User> users = Map.of("req@example.com", requester, "helper@example.com", helper, "stranger@example.com", stranger);

        ItemWishlistService svc = buildService(wishlists, offers, items, users);

        WishlistOfferDto createdOffer = svc.addOffer(50L, "I have a ladder near bus stand", 10L, "helper@example.com");
        assertEquals("ACTIVE", createdOffer.getStatus());
        assertEquals(10L, createdOffer.getLinkedItemId());
        assertEquals("Aluminum Ladder", createdOffer.getLinkedItemTitle());
        assertNotNull(createdOffer.getLenderTrust());

        // Author sees full offer + trust + linked item
        WishlistResponseDto authorView = svc.getWishlistById(50L, "req@example.com");
        assertEquals("Musiri, Tiruchirappalli, Tamil Nadu", authorView.getLocation());
        assertNull(authorView.getPincode());
        assertFalse(authorView.getLocation().contains("Secret Street"));
        assertEquals(1, authorView.getOffersCount());
        assertEquals(1, authorView.getOffers().size());

        // Stranger sees ONLY count & masked public area — zero private offers or messages
        WishlistResponseDto strangerView = svc.getWishlistById(50L, "stranger@example.com");
        assertEquals(1, strangerView.getOffersCount());
        assertTrue(strangerView.getOffers().isEmpty());
        assertNull(strangerView.getMyOffer());
        assertFalse(strangerView.getLocation().contains("Secret Street"));

        // Helper sees their own offer via myOffer
        WishlistResponseDto helperView = svc.getWishlistById(50L, "helper@example.com");
        assertTrue(helperView.getOffers().isEmpty());
        assertNotNull(helperView.getMyOffer());
        assertEquals(createdOffer.getId(), helperView.getMyOffer().getId());
    }

    @Test
    void blocksFakeHelpersDuplicateOffersDeclinedUsersAndLinkingOthersItems() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User troll = makeUser(2L, "Fake Troll", "troll@example.com");
        User realOwner = makeUser(3L, "Real Owner", "owner@example.com");

        Item someoneElsesItem = Item.builder().id(99L).title("Real Camera").category("Electronics").status(ItemStatus.AVAILABLE).owner(realOwner).build();
        Item wrongCategoryItem = Item.builder().id(98L).title("Ladder").category("Tools & DIY").status(ItemStatus.AVAILABLE).owner(troll).build();
        Item trollElectronicsItem = Item.builder().id(97L).title("Old DSLR").category("Electronics").status(ItemStatus.AVAILABLE).owner(troll).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(51L).title("DSLR Camera").category("Electronics").urgency("Today")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(51L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(
                99L, someoneElsesItem,
                98L, wrongCategoryItem,
                97L, trollElectronicsItem
        ));
        Map<String, User> users = Map.of("req@example.com", requester, "troll@example.com", troll, "owner@example.com", realOwner);

        ItemWishlistService svc = buildService(wishlists, offers, items, users);

        // Cannot link someone else's listing
        assertThrows(AccessDeniedException.class, () -> svc.addOffer(51L, "Pretending it is mine", 99L, "troll@example.com"));

        // Cannot send an unlinked blind offer or link an unrelated category (Tools & DIY for Electronics)
        assertThrows(IllegalArgumentException.class, () -> svc.addOffer(51L, "Chat first without item", null, "troll@example.com"));
        assertThrows(IllegalArgumentException.class, () -> svc.addOffer(51L, "Wrong category item", 98L, "troll@example.com"));

        // Valid linked matching-category offer works once; duplicate offer reuses instead of creating spam
        WishlistOfferDto first = svc.addOffer(51L, "Maybe I have it", 97L, "troll@example.com");
        WishlistOfferDto second = svc.addOffer(51L, "Spam repeat!", 97L, "troll@example.com");
        assertEquals(first.getId(), second.getId());
        assertEquals(1, offers.size());

        // Only requester can decline; declining blocks re-offering & messaging
        assertThrows(AccessDeniedException.class, () -> svc.declineOffer(first.getId(), "troll@example.com"));
        WishlistOfferDto declined = svc.declineOffer(first.getId(), "req@example.com");
        assertEquals("DECLINED", declined.getStatus());

        assertThrows(IllegalArgumentException.class, () -> svc.addOffer(51L, "Trying again", 97L, "troll@example.com"));
        assertThrows(IllegalArgumentException.class, () -> svc.addOfferMessage(first.getId(), "Spamming after decline", "troll@example.com"));
    }

    @Test
    void autoFulfillsWishlistWhenLinkedItemBookingIsAccepted() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User helper = makeUser(2L, "Helper", "helper@example.com");
        Item projector = Item.builder().id(20L).title("Projector").category("Electronics").status(ItemStatus.AVAILABLE).owner(helper).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(52L).title("Need Projector").category("Electronics").urgency("Weekend")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(52L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(20L, projector));
        Map<String, User> users = Map.of("req@example.com", requester, "helper@example.com", helper);

        ItemWishlistService svc = buildService(wishlists, offers, items, users);
        svc.addOffer(52L, "Here is my projector", 20L, "helper@example.com");

        // Simulating BorrowRequestService accepting requester's booking for projector (#20)
        svc.markFulfilledForLinkedItemBooking(20L, requester.getId());

        assertEquals(WishlistStatus.FULFILLED, wish.getStatus());
        // Public open feed no longer includes the fulfilled wish
        assertTrue(svc.getAllWishlists(null, null, null, null, "helper@example.com").isEmpty());
        // Author's own history still retains it
        assertEquals(1, svc.getMyWishlists("req@example.com").size());
        // Closed/fulfilled wish rejects new offers
        assertThrows(IllegalArgumentException.class, () -> svc.addOffer(52L, "Late offer", null, "helper@example.com"));
    }

    @Test
    void deletesWishlistWithExistingOfferMessagesCleanly() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User helper = makeUser(2L, "Helper", "helper@example.com");
        Item airpods = Item.builder().id(30L).title("Apple Airpods").category("Electronics").status(ItemStatus.AVAILABLE).owner(helper).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(53L).title("Airpods").category("Electronics").urgency("Urgently Today")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(53L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(30L, airpods));
        Map<String, User> users = Map.of("req@example.com", requester, "helper@example.com", helper);

        ItemWishlistService svc = buildService(wishlists, offers, items, users);
        WishlistOfferDto offer = svc.addOffer(53L, "I can lend my Airpods", 30L, "helper@example.com");
        svc.addOfferMessage(offer.getId(), "When do you need it?", "helper@example.com");

        assertThrows(AccessDeniedException.class, () -> svc.deleteWishlist(53L, "helper@example.com"));
        svc.deleteWishlist(53L, "req@example.com");
        assertTrue(wishlists.isEmpty());
    }

    @Test
    void blocksFulfilledWithZeroOffersButAllowsClosed() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User helper = makeUser(2L, "Helper", "helper@example.com");
        Item fan = Item.builder().id(40L).title("Bajaj Stand Fan").category("Home & Kitchen").status(ItemStatus.AVAILABLE).owner(helper).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(54L).title("Stand Fan").category("Home & Kitchen").urgency("Flexible")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(54L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(40L, fan));
        Map<String, User> users = Map.of("req@example.com", requester, "helper@example.com", helper);

        ItemWishlistService svc = buildService(wishlists, offers, items, users);

        // 0 offers -> FULFILLED is rejected, CLOSED is allowed
        assertThrows(IllegalArgumentException.class, () -> svc.updateWishlistStatus(54L, WishlistStatus.FULFILLED, "req@example.com"));
        WishlistResponseDto closed = svc.updateWishlistStatus(54L, WishlistStatus.CLOSED, "req@example.com");
        assertEquals(WishlistStatus.CLOSED, closed.getStatus());

        // Re-open, add 1 active offer -> FULFILLED now succeeds
        wish.setStatus(WishlistStatus.OPEN);
        svc.addOffer(54L, "I have a fan you can borrow", 40L, "helper@example.com");
        WishlistResponseDto fulfilled = svc.updateWishlistStatus(54L, WishlistStatus.FULFILLED, "req@example.com");
        assertEquals(WishlistStatus.FULFILLED, fulfilled.getStatus());
    }

    @Test
    void supportsMultipleHelpersPrivatelyAndFulfillsChosenOffer() {
        User requester = makeUser(1L, "Requester", "req@example.com");
        User helper1 = makeUser(2L, "Helper One", "h1@example.com");
        User helper2 = makeUser(3L, "Helper Two", "h2@example.com");
        Item pods1 = Item.builder().id(61L).title("Airpods Pro").category("Electronics").status(ItemStatus.AVAILABLE).owner(helper1).build();
        Item pods2 = Item.builder().id(62L).title("Airpods Gen 3").category("Electronics").status(ItemStatus.AVAILABLE).owner(helper2).build();
        ItemWishlist wish = ItemWishlist.builder()
                .id(55L).title("Need Airpods").category("Electronics").urgency("Urgently Today")
                .town("Musiri").district("Tiruchirappalli").state("Tamil Nadu")
                .status(WishlistStatus.OPEN).user(requester).offers(new ArrayList<>()).build();

        Map<Long, ItemWishlist> wishlists = new HashMap<>(Map.of(55L, wish));
        Map<Long, WishlistOffer> offers = new HashMap<>();
        Map<Long, Item> items = new HashMap<>(Map.of(61L, pods1, 62L, pods2));
        Map<String, User> users = Map.of(
                "req@example.com", requester,
                "h1@example.com", helper1,
                "h2@example.com", helper2
        );

        ItemWishlistService svc = buildService(wishlists, offers, items, users);
        WishlistOfferDto offer1 = svc.addOffer(55L, "I have Airpods Pro", 61L, "h1@example.com");
        WishlistOfferDto offer2 = svc.addOffer(55L, "I have Airpods Gen 3", 62L, "h2@example.com");

        // Author sees both active offers
        WishlistResponseDto authorView = svc.getWishlistById(55L, "req@example.com");
        assertEquals(2, authorView.getOffersCount());
        assertEquals(2, authorView.getOffers().size());

        // Helper 1 and Helper 2 each see ONLY their own myOffer (never each other's)
        WishlistResponseDto h1View = svc.getWishlistById(55L, "h1@example.com");
        assertTrue(h1View.getOffers().isEmpty());
        assertEquals(offer1.getId(), h1View.getMyOffer().getId());

        WishlistResponseDto h2View = svc.getWishlistById(55L, "h2@example.com");
        assertTrue(h2View.getOffers().isEmpty());
        assertEquals(offer2.getId(), h2View.getMyOffer().getId());

        // Declining Helper 2 leaves Helper 1 ACTIVE and visible to requester
        WishlistOfferDto declined2 = svc.declineOffer(offer2.getId(), "req@example.com");
        assertEquals("DECLINED", declined2.getStatus());
        WishlistResponseDto afterDeclineView = svc.getWishlistById(55L, "req@example.com");
        assertEquals(1, afterDeclineView.getOffersCount());
        assertEquals(1, afterDeclineView.getOffers().size());
        assertEquals(offer1.getId(), afterDeclineView.getOffers().get(0).getId());

        // Choosing and accepting Helper 1's item fulfills the wishlist automatically
        svc.markFulfilledForLinkedItemBooking(61L, requester.getId());
        assertEquals(WishlistStatus.FULFILLED, wish.getStatus());
    }
}
