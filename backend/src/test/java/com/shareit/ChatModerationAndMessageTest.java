package com.shareit;

import com.shareit.dto.MessageRequestDto;
import com.shareit.dto.MessageResponseDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Item;
import com.shareit.model.Message;
import com.shareit.model.RequestStatus;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.MessageRepository;
import com.shareit.repository.UserRepository;
import com.shareit.service.ContentModerationService;
import com.shareit.service.MessageService;
import com.shareit.util.ChatModerationHelper;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class ChatModerationAndMessageTest {

    @Test
    void blocksProfanityAndExplicitWordsWithoutFalsePositives() {
        assertTrue(ChatModerationHelper.containsProfanity("fuck"));
        assertTrue(ChatModerationHelper.containsProfanity("Sex"));
        assertTrue(ChatModerationHelper.containsProfanity("what the f*ck"));
        assertTrue(ChatModerationHelper.containsProfanity("what the f**k"));
        assertTrue(ChatModerationHelper.containsProfanity("send nudes please"));

        // Must NOT trigger on legitimate sharing words
        assertFalse(ChatModerationHelper.containsProfanity("Hi, can I pick up the ladder around 6 PM?"));
        assertFalse(ChatModerationHelper.containsProfanity("Six days exchange near classic bakery, Musiri"));
        assertFalse(ChatModerationHelper.containsProfanity("Thank you! Passed by your assistant's gate."));

        assertThrows(IllegalArgumentException.class,
                () -> ChatModerationHelper.validateSafeMessage("fuck", null));
        assertThrows(IllegalArgumentException.class,
                () -> ChatModerationHelper.validateSafeMessage("Sex", null));
        assertDoesNotThrow(
                () -> ChatModerationHelper.validateSafeMessage("Hello, on my way now!", null));
    }

    @Test
    void masksLegacyProfanityCleanlyWithStars() {
        assertEquals("****", ChatModerationHelper.maskLegacyProfanity("fuck"));
        assertEquals("***", ChatModerationHelper.maskLegacyProfanity("Sex"));
        assertEquals("Please stop saying ****", ChatModerationHelper.maskLegacyProfanity("Please stop saying shit"));
        assertEquals("Six days exchange", ChatModerationHelper.maskLegacyProfanity("Six days exchange"));
    }

    private record TestFixture(MessageService service, Map<Long, Message> store, BorrowRequest req) {}

    private TestFixture createFixture(RequestStatus status) {
        User owner = User.builder().id(1L).fullName("Madhan").email("lender@example.com").build();
        User borrower = User.builder().id(2L).fullName("Borrower").email("borrower@example.com").build();
        Item item = Item.builder().id(10L).title("Ladder").owner(owner).build();
        BorrowRequest req = BorrowRequest.builder()
                .id(100L)
                .item(item)
                .borrower(borrower)
                .startDate(LocalDate.now())
                .endDate(LocalDate.now().plusDays(1))
                .status(status)
                .build();

        Map<Long, Message> store = new HashMap<>();
        AtomicLong seq = new AtomicLong(1);

        MessageRepository msgRepo = (MessageRepository) Proxy.newProxyInstance(
                MessageRepository.class.getClassLoader(),
                new Class<?>[]{MessageRepository.class},
                (p, m, args) -> {
                    switch (m.getName()) {
                        case "save" -> {
                            Message msg = (Message) args[0];
                            if (msg.getId() == null) {
                                msg.setId(seq.getAndIncrement());
                            }
                            if (msg.getSentAt() == null) {
                                msg.setSentAt(LocalDateTime.now());
                            }
                            store.put(msg.getId(), msg);
                            return msg;
                        }
                        case "findById" -> {
                            return Optional.ofNullable(store.get((Long) args[0]));
                        }
                        case "findByBorrowRequestIdOrderBySentAtAsc" -> {
                            return store.values().stream()
                                    .filter(x -> x.getBorrowRequest().getId().equals(args[0]))
                                    .toList();
                        }
                        case "delete" -> {
                            Message target = (Message) args[0];
                            store.remove(target.getId());
                            return null;
                        }
                        default -> {
                            return null;
                        }
                    }
                }
        );

        BorrowRequestRepository reqRepo = (BorrowRequestRepository) Proxy.newProxyInstance(
                BorrowRequestRepository.class.getClassLoader(),
                new Class<?>[]{BorrowRequestRepository.class},
                (p, m, args) -> "findById".equals(m.getName()) && req.getId().equals(args[0])
                        ? Optional.of(req)
                        : Optional.empty()
        );

        UserRepository userRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (p, m, args) -> {
                    if (!"findByEmail".equals(m.getName())) return Optional.empty();
                    String email = String.valueOf(args[0]);
                    if ("lender@example.com".equalsIgnoreCase(email)) return Optional.of(owner);
                    if ("borrower@example.com".equalsIgnoreCase(email)) return Optional.of(borrower);
                    return Optional.empty();
                }
        );

        ContentModerationService noOpOpenAi = new ContentModerationService(new com.fasterxml.jackson.databind.ObjectMapper(), "");
        MessageService service = new MessageService(msgRepo, reqRepo, userRepo, noOpOpenAi);
        return new TestFixture(service, store, req);
    }

    @Test
    void senderCanSendEditAndDeleteMessageWhileOtherUserIsDenied() {
        TestFixture f = createFixture(RequestStatus.ACCEPTED);

        MessageRequestDto safeReq = new MessageRequestDto();
        safeReq.setContent("Hi, coming at 5 PM");
        MessageResponseDto sent = f.service().sendMessage(100L, safeReq, "borrower@example.com");
        assertEquals("Hi, coming at 5 PM", sent.getContent());
        assertFalse(sent.isEdited());

        // Another user cannot edit or delete someone else's message
        MessageRequestDto hijackEdit = new MessageRequestDto();
        hijackEdit.setContent("Hacked");
        assertThrows(AccessDeniedException.class,
                () -> f.service().editMessage(sent.getId(), hijackEdit, "lender@example.com"));
        assertThrows(AccessDeniedException.class,
                () -> f.service().deleteMessage(sent.getId(), "lender@example.com"));

        // Sender cannot edit a message into profanity
        MessageRequestDto badEdit = new MessageRequestDto();
        badEdit.setContent("fuck you");
        assertThrows(IllegalArgumentException.class,
                () -> f.service().editMessage(sent.getId(), badEdit, "borrower@example.com"));

        // Sender can edit cleanly and delete cleanly
        MessageRequestDto goodEdit = new MessageRequestDto();
        goodEdit.setContent("Hi, coming at 5:30 PM");
        MessageResponseDto edited = f.service().editMessage(sent.getId(), goodEdit, "borrower@example.com");
        assertEquals("Hi, coming at 5:30 PM", edited.getContent());
        assertTrue(edited.isEdited());
        assertNotNull(edited.getEditedAt());

        f.service().deleteMessage(sent.getId(), "borrower@example.com");
        assertTrue(f.service().getMessagesByRequest(100L, "borrower@example.com").isEmpty());
    }

    @Test
    void profanityIsBlockedOnSendAndLegacyBadRowsReturnMasked() {
        TestFixture f = createFixture(RequestStatus.ACCEPTED);

        MessageRequestDto badReq = new MessageRequestDto();
        badReq.setContent("Sex");
        assertThrows(IllegalArgumentException.class,
                () -> f.service().sendMessage(100L, badReq, "lender@example.com"));
        assertTrue(f.store().isEmpty());

        // Simulate an older DB row from before moderation existed
        Message legacy = Message.builder()
                .id(99L)
                .borrowRequest(f.req())
                .sender(f.req().getBorrower())
                .content("fuck")
                .sentAt(LocalDateTime.now())
                .build();
        f.store().put(99L, legacy);

        List<MessageResponseDto> fetched = f.service().getMessagesByRequest(100L, "lender@example.com");
        assertEquals(1, fetched.size());
        assertEquals("****", fetched.get(0).getContent());
    }

    @Test
    void readOnlyCompletedBookingsBlockSendEditAndDelete() {
        TestFixture f = createFixture(RequestStatus.RETURNED);
        Message legacy = Message.builder()
                .id(50L)
                .borrowRequest(f.req())
                .sender(f.req().getBorrower())
                .content("Thanks!")
                .sentAt(LocalDateTime.now())
                .build();
        f.store().put(50L, legacy);

        MessageRequestDto reqDto = new MessageRequestDto();
        reqDto.setContent("One more thing");

        assertThrows(IllegalArgumentException.class,
                () -> f.service().sendMessage(100L, reqDto, "borrower@example.com"));
        assertThrows(IllegalArgumentException.class,
                () -> f.service().editMessage(50L, reqDto, "borrower@example.com"));
        assertThrows(IllegalArgumentException.class,
                () -> f.service().deleteMessage(50L, "borrower@example.com"));
    }
}
