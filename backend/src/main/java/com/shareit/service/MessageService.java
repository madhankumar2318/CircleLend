package com.shareit.service;

import com.shareit.dto.MessageRequestDto;
import com.shareit.dto.MessageResponseDto;
import com.shareit.model.BorrowRequest;
import com.shareit.model.Message;
import com.shareit.model.RequestStatus;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.MessageRepository;
import com.shareit.repository.UserRepository;
import com.shareit.security.HtmlSanitizer;
import com.shareit.util.ChatModerationHelper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class MessageService {

    private final MessageRepository messageRepository;
    private final BorrowRequestRepository borrowRequestRepository;
    private final UserRepository userRepository;
    private final ContentModerationService contentModerationService;

    @Transactional
    public MessageResponseDto sendMessage(Long requestId, MessageRequestDto dto, String userEmail) {
        User sender = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        BorrowRequest request = borrowRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Borrow request not found with id: " + requestId));

        // Security check: Only borrower or lender of this request can send messages
        boolean isBorrower = request.getBorrower().getId().equals(sender.getId());
        boolean isOwner = request.getItem().getOwner().getId().equals(sender.getId());

        if (!isBorrower && !isOwner) {
            throw new AccessDeniedException("You are not part of this borrow request conversation");
        }

        if (isChatReadOnly(request)) {
            throw new IllegalArgumentException("Booking is completed or closed — chat is read-only.");
        }

        String sanitized = HtmlSanitizer.sanitize(dto.getContent());
        if (sanitized == null || sanitized.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        ChatModerationHelper.validateSafeMessage(sanitized, contentModerationService);

        long nowEpochMs = System.currentTimeMillis();
        Message message = Message.builder()
                .borrowRequest(request)
                .sender(sender)
                .content(sanitized)
                .edited(false)
                .deletedForEveryone(false)
                .deletedBySender(false)
                .deletedByRecipient(false)
                .sentEpochMs(nowEpochMs)
                .build();

        Message saved = messageRepository.save(message);
        return mapToDto(saved, nowEpochMs);
    }

    @Transactional
    public MessageResponseDto editMessage(Long messageId, MessageRequestDto dto, String userEmail) {
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found with id: " + messageId));

        if (!message.getSender().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("You can only edit your own messages");
        }

        BorrowRequest request = message.getBorrowRequest();
        if (isChatReadOnly(request)) {
            throw new IllegalArgumentException("Booking is completed or closed — chat is read-only.");
        }

        if (message.isDeletedForEveryone()) {
            throw new IllegalArgumentException("Deleted messages cannot be edited.");
        }

        long nowEpochMs = System.currentTimeMillis();
        if (!ChatModerationHelper.isWithinActionWindow(message.getSentEpochMs(), message.getSentAt(), nowEpochMs)) {
            throw new IllegalArgumentException("Messages can only be edited within 15 minutes of sending.");
        }

        String sanitized = HtmlSanitizer.sanitize(dto.getContent());
        if (sanitized == null || sanitized.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        ChatModerationHelper.validateSafeMessage(sanitized, contentModerationService);

        message.setContent(sanitized);
        message.setEdited(true);
        message.setEditedAt(ZonedDateTime.now(ZoneId.of("Asia/Kolkata")).toLocalDateTime());

        Message saved = messageRepository.save(message);
        return mapToDto(saved, nowEpochMs);
    }

    @Transactional
    public MessageResponseDto deleteMessage(Long messageId, String userEmail) {
        return deleteMessage(messageId, "EVERYONE", userEmail);
    }

    @Transactional
    public MessageResponseDto deleteMessage(Long messageId, String scope, String userEmail) {
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found with id: " + messageId));

        BorrowRequest request = message.getBorrowRequest();
        boolean isBorrower = request.getBorrower().getId().equals(currentUser.getId());
        boolean isOwner = request.getItem().getOwner().getId().equals(currentUser.getId());
        if (!isBorrower && !isOwner) {
            throw new AccessDeniedException("You are not part of this borrow request conversation");
        }

        if (isChatReadOnly(request)) {
            throw new IllegalArgumentException("Booking is completed or closed — chat is read-only.");
        }

        String normalizedScope = ChatModerationHelper.normalizeDeleteScope(scope);
        boolean isSender = message.getSender().getId().equals(currentUser.getId());

        if ("ME".equals(normalizedScope)) {
            // Delete for me is allowed anytime for any message in the user's conversation
            if (isSender) {
                message.setDeletedBySender(true);
            } else {
                message.setDeletedByRecipient(true);
            }
            messageRepository.save(message);
            return null;
        }

        // Delete for everyone: sender-only and strictly within 15 minutes from original message
        if (!isSender) {
            throw new AccessDeniedException("You can only delete your own messages for everyone");
        }
        if (message.isDeletedForEveryone()) {
            return mapToDto(message, System.currentTimeMillis());
        }

        long nowEpochMs = System.currentTimeMillis();
        if (!ChatModerationHelper.isWithinActionWindow(message.getSentEpochMs(), message.getSentAt(), nowEpochMs)) {
            throw new IllegalArgumentException("Messages can only be deleted for everyone within 15 minutes of sending.");
        }

        message.setDeletedForEveryone(true);
        message.setDeletedAt(ZonedDateTime.now(ZoneId.of("Asia/Kolkata")).toLocalDateTime());
        message.setContent(ChatModerationHelper.DELETED_FOR_EVERYONE_PLACEHOLDER);
        message.setEdited(false);
        message.setEditedAt(null);

        Message saved = messageRepository.save(message);
        return mapToDto(saved, nowEpochMs);
    }

    @Transactional(readOnly = true)
    public List<MessageResponseDto> getMessagesByRequest(Long requestId, String userEmail) {
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        BorrowRequest request = borrowRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Borrow request not found with id: " + requestId));

        boolean isBorrower = request.getBorrower().getId().equals(currentUser.getId());
        boolean isOwner = request.getItem().getOwner().getId().equals(currentUser.getId());

        if (!isBorrower && !isOwner) {
            throw new AccessDeniedException("You are not part of this borrow request conversation");
        }

        long nowEpochMs = System.currentTimeMillis();
        Long currentUserId = currentUser.getId();
        return messageRepository.findByBorrowRequestIdOrderBySentAtAsc(requestId)
                .stream()
                .filter(msg -> {
                    boolean isSender = msg.getSender().getId().equals(currentUserId);
                    return isSender ? !msg.isDeletedBySender() : !msg.isDeletedByRecipient();
                })
                .map(msg -> mapToDto(msg, nowEpochMs))
                .collect(Collectors.toList());
    }

    private boolean isChatReadOnly(BorrowRequest request) {
        if (request == null) {
            return false;
        }
        return request.getStatus() == RequestStatus.RETURNED
                || request.getStatus() == RequestStatus.REJECTED
                || request.getStatus() == RequestStatus.CANCELLED
                || request.getReturnedAt() != null;
    }

    private MessageResponseDto mapToDto(Message msg, long nowEpochMs) {
        boolean wiped = msg.isDeletedForEveryone();
        return MessageResponseDto.builder()
                .id(msg.getId())
                .requestId(msg.getBorrowRequest().getId())
                .senderId(msg.getSender().getId())
                .senderName(msg.getSender().getFullName())
                .senderEmail(msg.getSender().getEmail())
                .content(wiped ? "" : ChatModerationHelper.maskLegacyProfanity(msg.getContent()))
                .edited(!wiped && msg.isEdited())
                .editedAt(wiped ? null : msg.getEditedAt())
                .deletedForEveryone(wiped)
                .sentEpochMs(ChatModerationHelper.resolveSentEpochMs(msg.getSentEpochMs(), msg.getSentAt(), nowEpochMs))
                .sentAt(msg.getSentAt())
                .build();
    }
}
