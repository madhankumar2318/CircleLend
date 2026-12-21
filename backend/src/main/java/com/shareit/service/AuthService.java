package com.shareit.service;

import com.shareit.dto.AuthResponse;
import com.shareit.dto.ForgotPasswordRequest;
import com.shareit.dto.LoginRequest;
import com.shareit.dto.RegisterRequest;
import com.shareit.dto.ResetPasswordRequest;
import com.shareit.model.PasswordResetToken;
import com.shareit.model.Role;
import com.shareit.model.User;
import com.shareit.repository.PasswordResetTokenRepository;
import com.shareit.repository.RefreshTokenRepository;
import com.shareit.repository.UserRepository;
import com.shareit.security.CustomUserDetails;
import com.shareit.security.HtmlSanitizer;
import com.shareit.security.JwtService;
import com.shareit.security.TokenBlacklistService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final TokenBlacklistService tokenBlacklistService;
    private final RefreshTokenService refreshTokenService;
    private final AuthenticationManager authenticationManager;
    private final SecureRandom secureRandom = new SecureRandom();

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String cleanEmail = request.getEmail().toLowerCase().trim();
        if (userRepository.existsByEmail(cleanEmail)) {
            throw new IllegalArgumentException("Email is already registered. Please log in or use another email.");
        }

        // Extract exact last 10 digits regardless of spaces, dashes, or +91 prefix
        String tenDigitPhone = extractLast10Digits(request.getPhone());

        if (!tenDigitPhone.isEmpty()) {
            if (userRepository.existsByNormalizedPhone(tenDigitPhone)) {
                throw new IllegalArgumentException("Mobile number is already registered with another account. Please use a different number.");
            }
        }

        // Canonical format stored in DB: +91 XXXXXXXXXX
        String formattedPhone = !tenDigitPhone.isEmpty() ? ("+91 " + tenDigitPhone) : null;

        User user = User.builder()
                .fullName(HtmlSanitizer.sanitize(request.getFullName()))
                .email(cleanEmail)
                .password(passwordEncoder.encode(request.getPassword()))
                .phone(formattedPhone)
                .role(Role.USER)
                .build();

        User savedUser = userRepository.save(user);
        CustomUserDetails userDetails = new CustomUserDetails(savedUser);
        String jwtToken = jwtService.generateToken(userDetails);
        com.shareit.model.RefreshToken refreshToken = refreshTokenService.createRefreshToken(savedUser);

        return AuthResponse.builder()
                .token(jwtToken)
                .refreshToken(refreshToken.getToken())
                .id(savedUser.getId())
                .fullName(savedUser.getFullName())
                .email(savedUser.getEmail())
                .role(savedUser.getRole().name())
                .phone(savedUser.getPhone())
                .neighborhood(savedUser.getNeighborhood())
                .bio(savedUser.getBio())
                .avatarUrl(savedUser.getAvatarUrl())
                .hidePhoneNumber(savedUser.isHidePhoneNumber())
                .build();
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String email = request.getEmail().toLowerCase().trim();

        try {
            authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(
                            email,
                            request.getPassword()
                    )
            );
        } catch (Exception e) {
            throw new BadCredentialsException("Invalid email or password. Please check your credentials and try again.");
        }

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        CustomUserDetails userDetails = new CustomUserDetails(user);
        String jwtToken = jwtService.generateToken(userDetails);
        com.shareit.model.RefreshToken refreshToken = refreshTokenService.createRefreshToken(user);

        return AuthResponse.builder()
                .token(jwtToken)
                .refreshToken(refreshToken.getToken())
                .id(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .role(user.getRole().name())
                .phone(user.getPhone())
                .neighborhood(user.getNeighborhood())
                .bio(user.getBio())
                .avatarUrl(user.getAvatarUrl())
                .hidePhoneNumber(user.isHidePhoneNumber())
                .build();
    }

    @Transactional
    public AuthResponse refreshAccessToken(String refreshTokenString) {
        com.shareit.model.RefreshToken newRefreshToken = refreshTokenService.rotateRefreshToken(refreshTokenString);
        User user = newRefreshToken.getUser();
        CustomUserDetails userDetails = new CustomUserDetails(user);
        String newAccessToken = jwtService.generateToken(userDetails);

        return AuthResponse.builder()
                .token(newAccessToken)
                .refreshToken(newRefreshToken.getToken())
                .id(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .role(user.getRole().name())
                .phone(user.getPhone())
                .neighborhood(user.getNeighborhood())
                .bio(user.getBio())
                .avatarUrl(user.getAvatarUrl())
                .hidePhoneNumber(user.isHidePhoneNumber())
                .build();
    }

    @Transactional
    public void logout(String accessToken, String refreshTokenString) {
        if (accessToken != null && !accessToken.trim().isEmpty()) {
            tokenBlacklistService.blacklistToken(accessToken);
        }
        if (refreshTokenString != null && !refreshTokenString.trim().isEmpty()) {
            refreshTokenService.revokeToken(refreshTokenString);
        }
    }

    @Transactional
    public Map<String, Object> requestPasswordReset(ForgotPasswordRequest request) {
        String cleanEmail = request.getEmail().toLowerCase().trim();
        User user = userRepository.findByEmail(cleanEmail)
                .filter(User::isActive)
                .orElseThrow(() -> new IllegalArgumentException(
                        "We could not verify an account with those details. Please check your email and registered mobile number or full name."
                ));

        String storedPhone = extractLast10Digits(user.getPhone());
        boolean verified;
        if (!storedPhone.isEmpty()) {
            String inputPhone = extractLast10Digits(request.getPhone());
            verified = !inputPhone.isEmpty() && storedPhone.equals(inputPhone);
        } else {
            String inputName = request.getFullName() != null ? request.getFullName().trim() : "";
            String storedName = user.getFullName() != null ? user.getFullName().trim() : "";
            verified = !inputName.isEmpty() && storedName.equalsIgnoreCase(inputName);
        }

        if (!verified) {
            throw new IllegalArgumentException(
                    "We could not verify an account with those details. Please check your email and registered mobile number or full name."
            );
        }

        passwordResetTokenRepository.deleteByUser(user);

        String code = String.valueOf(100000 + secureRandom.nextInt(900000));
        PasswordResetToken resetToken = PasswordResetToken.builder()
                .user(user)
                .codeHash(passwordEncoder.encode(code))
                .expiresAt(Instant.now().plusSeconds(600))
                .used(false)
                .attempts(0)
                .build();
        passwordResetTokenRepository.save(resetToken);

        return Map.of(
                "message", "Account verified! Enter this 6-digit recovery code below within 10 minutes to set your new password.",
                "resetCode", code,
                "expiresInMinutes", 10
        );
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String cleanEmail = request.getEmail().toLowerCase().trim();
        User user = userRepository.findByEmail(cleanEmail)
                .filter(User::isActive)
                .orElseThrow(() -> new IllegalArgumentException("Invalid or expired password recovery request."));

        PasswordResetToken token = passwordResetTokenRepository
                .findTopByUserAndUsedFalseOrderByCreatedAtDesc(user)
                .orElseThrow(() -> new IllegalArgumentException("No active recovery code found. Please request a new code."));

        if (token.getExpiresAt().isBefore(Instant.now())) {
            token.setUsed(true);
            passwordResetTokenRepository.save(token);
            throw new IllegalArgumentException("Your recovery code has expired. Please request a new code.");
        }

        if (token.getAttempts() >= 5) {
            token.setUsed(true);
            passwordResetTokenRepository.save(token);
            throw new IllegalArgumentException("Too many incorrect recovery code attempts. Please request a new code.");
        }

        if (!passwordEncoder.matches(request.getResetCode().trim(), token.getCodeHash())) {
            token.setAttempts(token.getAttempts() + 1);
            passwordResetTokenRepository.save(token);
            throw new IllegalArgumentException("Invalid 6-digit recovery code. Please check and try again.");
        }

        if (passwordEncoder.matches(request.getNewPassword(), user.getPassword())) {
            throw new IllegalArgumentException("New password must be different from your current password.");
        }

        user.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);

        token.setUsed(true);
        passwordResetTokenRepository.save(token);

        // Invalidate all existing sessions after password reset
        refreshTokenRepository.deleteByUser(user);
    }

    private String extractLast10Digits(String phone) {
        if (phone == null) return "";
        String rawPhone = phone.replaceAll("[^0-9]", "");
        return rawPhone.length() >= 10 ? rawPhone.substring(rawPhone.length() - 10) : rawPhone;
    }
}
