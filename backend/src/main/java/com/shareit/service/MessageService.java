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

        Message message = Message.builder()
                .borrowRequest(request)
                .sender(sender)
                .content(sanitized)
                .edited(false)
                .build();

        Message saved = messageRepository.save(message);
        return mapToDto(saved);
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

        String sanitized = HtmlSanitizer.sanitize(dto.getContent());
        if (sanitized == null || sanitized.isBlank()) {
            throw new IllegalArgumentException("Message content cannot be empty");
        }
        ChatModerationHelper.validateSafeMessage(sanitized, contentModerationService);

        message.setContent(sanitized);
        message.setEdited(true);
        message.setEditedAt(ZonedDateTime.now(ZoneId.of("Asia/Kolkata")).toLocalDateTime());

        Message saved = messageRepository.save(message);
        return mapToDto(saved);
    }

    @Transactional
    public void deleteMessage(Long messageId, String userEmail) {
        User currentUser = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Message message = messageRepository.findById(messageId)
                .orElseThrow(() -> new IllegalArgumentException("Message not found with id: " + messageId));

        if (!message.getSender().getId().equals(currentUser.getId())) {
            throw new AccessDeniedException("You can only delete your own messages");
        }

        BorrowRequest request = message.getBorrowRequest();
        if (isChatReadOnly(request)) {
            throw new IllegalArgumentException("Booking is completed or closed — chat is read-only.");
        }

        messageRepository.delete(message);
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

        return messageRepository.findByBorrowRequestIdOrderBySentAtAsc(requestId)
                .stream()
                .map(this::mapToDto)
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

    private MessageResponseDto mapToDto(Message msg) {
        return MessageResponseDto.builder()
                .id(msg.getId())
                .requestId(msg.getBorrowRequest().getId())
                .senderId(msg.getSender().getId())
                .senderName(msg.getSender().getFullName())
                .senderEmail(msg.getSender().getEmail())
                .content(ChatModerationHelper.maskLegacyProfanity(msg.getContent()))
                .edited(msg.isEdited())
                .editedAt(msg.getEditedAt())
                .sentAt(msg.getSentAt())
                .build();
    }
}

