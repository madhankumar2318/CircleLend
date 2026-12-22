package com.shareit;

import com.shareit.dto.ForgotPasswordRequest;
import com.shareit.dto.LoginRequest;
import com.shareit.dto.RegisterRequest;
import com.shareit.dto.ResetPasswordRequest;
import com.shareit.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.context.TestPropertySource;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@TestPropertySource(locations = "classpath:application-test.properties")
class AuthPasswordResetTest {

    @Autowired
    private AuthService authService;

    @Test
    void forgotAndResetPassword_verifiesIdentityAndAllowsLoginWithNewPassword() {
        authService.register(RegisterRequest.builder()
                .fullName("Recover User")
                .email("recover.user@example.com")
                .password("OldPass@123")
                .phone("9111222333")
                .build());

        assertThrows(IllegalArgumentException.class, () ->
                authService.requestPasswordReset(ForgotPasswordRequest.builder()
                        .email("recover.user@example.com")
                        .phone("9999999999")
                        .build())
        );

        Map<String, Object> resetInfo = authService.requestPasswordReset(ForgotPasswordRequest.builder()
                .email("recover.user@example.com")
                .phone("+91 9111222333")
                .build());
        String code = (String) resetInfo.get("resetCode");
        assertNotNull(code);
        assertEquals(6, code.length());

        assertThrows(IllegalArgumentException.class, () ->
                authService.resetPassword(ResetPasswordRequest.builder()
                        .email("recover.user@example.com")
                        .resetCode("000000")
                        .newPassword("NewPass@123")
                        .build())
        );

        authService.resetPassword(ResetPasswordRequest.builder()
                .email("recover.user@example.com")
                .resetCode(code)
                .newPassword("NewPass@123")
                .build());

        assertThrows(BadCredentialsException.class, () ->
                authService.login(LoginRequest.builder()
                        .email("recover.user@example.com")
                        .password("OldPass@123")
                        .build())
        );

        var authRes = authService.login(LoginRequest.builder()
                .email("recover.user@example.com")
                .password("NewPass@123")
                .build());
        assertNotNull(authRes.getToken());
    }
}
