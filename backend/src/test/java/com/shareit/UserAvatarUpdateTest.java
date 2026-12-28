package com.shareit;

import com.shareit.dto.UserProfileDto;
import com.shareit.model.Role;
import com.shareit.model.User;
import com.shareit.repository.BorrowRequestRepository;
import com.shareit.repository.ItemRepository;
import com.shareit.repository.RefreshTokenRepository;
import com.shareit.repository.UserRepository;
import com.shareit.security.JwtService;
import com.shareit.security.TokenBlacklistService;
import com.shareit.service.AuditLogService;
import com.shareit.service.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class UserAvatarUpdateTest {

    private UserService createUserService(UserRepository userRepository) {
        return new UserService(
                userRepository,
                mock(JwtService.class),
                mock(AuditLogService.class),
                mock(PasswordEncoder.class),
                mock(BorrowRequestRepository.class),
                mock(ItemRepository.class),
                mock(RefreshTokenRepository.class),
                mock(TokenBlacklistService.class)
        );
    }

    @Test
    void updateAvatar_persistsValidUrlAndAllowsClearing() {
        UserRepository userRepository = mock(UserRepository.class);
        UserService userService = createUserService(userRepository);

        User user = User.builder()
                .id(1L)
                .fullName("Madhan Kumar")
                .email("madhan@example.com")
                .role(Role.USER)
                .build();
        when(userRepository.findByEmail("madhan@example.com")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserProfileDto updated = userService.updateAvatar("madhan@example.com", "https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg");
        assertEquals("https://res.cloudinary.com/demo/image/upload/v1/avatar.jpg", updated.getAvatarUrl());

        UserProfileDto cleared = userService.updateAvatar("madhan@example.com", "");
        assertNull(cleared.getAvatarUrl());
    }

    @Test
    void updateAvatar_rejectsUnsafeScheme() {
        UserRepository userRepository = mock(UserRepository.class);
        UserService userService = createUserService(userRepository);

        User user = User.builder()
                .id(1L)
                .fullName("Madhan Kumar")
                .email("madhan@example.com")
                .role(Role.USER)
                .build();
        when(userRepository.findByEmail("madhan@example.com")).thenReturn(Optional.of(user));

        assertThrows(IllegalArgumentException.class, () ->
                userService.updateAvatar("madhan@example.com", "javascript:alert(1)")
        );
    }
}
