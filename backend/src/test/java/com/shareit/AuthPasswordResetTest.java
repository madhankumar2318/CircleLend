package com.shareit;

import com.shareit.dto.ForgotPasswordRequest;
import com.shareit.dto.LoginRequest;
import com.shareit.dto.RegisterRequest;
import com.shareit.dto.ResetPasswordRequest;
import com.shareit.service.AuthService;
import com.shareit.service.PasswordResetMailService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.context.TestPropertySource;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@SpringBootTest
@TestPropertySource(locations = "classpath:application-test.properties")
class AuthPasswordResetTest {

    @Autowired
    private AuthService authService;

    @MockBean
    private PasswordResetMailService passwordResetMailService;

    @Test
    void oneClickEmailResetLink_sendsHashedTokenAndAllowsPasswordReset() {
        when(passwordResetMailService.isConfigured()).thenReturn(true);

        authService.register(RegisterRequest.builder()
                .fullName("Recover User")
                .email("recover.link.user@example.com")
                .password("OldPass@123")
                .phone("9111222333")
                .build());

        // Unknown email still returns generic success without sending email
        var unknownRes = authService.requestPasswordReset(ForgotPasswordRequest.builder()
                .email("nobody@example.com")
                .build());
        assertNotNull(unknownRes.get("message"));
        verify(passwordResetMailService, never()).sendPasswordResetEmail(eq("nobody@example.com"), any(), any());

        // Valid email sends a one-click reset token
        authService.requestPasswordReset(ForgotPasswordRequest.builder()
                .email("recover.link.user@example.com")
                .build());

        ArgumentCaptor<String> tokenCaptor = ArgumentCaptor.forClass(String.class);
        verify(passwordResetMailService, times(1))
                .sendPasswordResetEmail(eq("recover.link.user@example.com"), eq("Recover User"), tokenCaptor.capture());

        String rawToken = tokenCaptor.getValue();
        assertNotNull(rawToken);
        assertTrue(rawToken.length() >= 32);

        // Invalid token is rejected
        assertThrows(IllegalArgumentException.class, () ->
                authService.resetPassword(ResetPasswordRequest.builder()
                        .token("invalid-token-value")
                        .newPassword("NewPass@123")
                        .build())
        );

        // Valid token resets password
        authService.resetPassword(ResetPasswordRequest.builder()
                .token(rawToken)
                .newPassword("NewPass@123")
                .build());

        // Token cannot be reused
        assertThrows(IllegalArgumentException.class, () ->
                authService.resetPassword(ResetPasswordRequest.builder()
                        .token(rawToken)
                        .newPassword("AnotherPass@123")
                        .build())
        );

        // Old password fails, new password succeeds
        assertThrows(BadCredentialsException.class, () ->
                authService.login(LoginRequest.builder()
                        .email("recover.link.user@example.com")
                        .password("OldPass@123")
                        .build())
        );

        var authRes = authService.login(LoginRequest.builder()
                .email("recover.link.user@example.com")
                .password("NewPass@123")
                .build());
        assertNotNull(authRes.getToken());
    }
}
