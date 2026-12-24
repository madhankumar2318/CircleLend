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
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.Deque;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetMailService passwordResetMailService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final TokenBlacklistService tokenBlacklistService;
    private final RefreshTokenService refreshTokenService;
    private final AuthenticationManager authenticationManager;
    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, Deque<Instant>> resetEmailTimestamps = new ConcurrentHashMap<>();
    private static final int MAX_RESET_EMAILS_PER_HOUR = 5;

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
        if (!passwordResetMailService.isConfigured()) {
            throw new IllegalStateException(
                    "Password reset email service is not configured on the server yet. Please contact support."
            );
        }

        String cleanEmail = request.getEmail().toLowerCase().trim();
        if (!allowHourlyResetEmail(cleanEmail)) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "You have reached the maximum of 5 reset requests per hour. Please check your Spam folder or try again later."
            );
        }

        userRepository.findByEmail(cleanEmail)
                .filter(User::isActive)
                .ifPresent(user -> {
                    boolean withinCooldown = passwordResetTokenRepository
                            .findTopByUserOrderByCreatedAtDesc(user)
                            .map(last -> last.getCreatedAt().isAfter(Instant.now().minusSeconds(60)))
                            .orElse(false);
                    if (withinCooldown) {
                        return;
                    }

                    passwordResetTokenRepository.deleteByUser(user);

                    byte[] randomBytes = new byte[32];
                    secureRandom.nextBytes(randomBytes);
                    String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

                    PasswordResetToken resetToken = PasswordResetToken.builder()
                            .user(user)
                            .codeHash(sha256Hex(rawToken))
                            .expiresAt(Instant.now().plusSeconds(900))
                            .used(false)
                            .attempts(0)
                            .build();
                    passwordResetTokenRepository.save(resetToken);

                    passwordResetMailService.sendPasswordResetEmail(user.getEmail(), user.getFullName(), rawToken);
                });

        return Map.of(
                "message", "If an account exists for that email, a password reset link has been sent to your inbox."
        );
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String tokenHash = sha256Hex(request.getToken().trim());
        PasswordResetToken token = passwordResetTokenRepository
                .findByCodeHashAndUsedFalse(tokenHash)
                .orElseThrow(() -> new IllegalArgumentException("Invalid or expired password reset link. Please request a new one."));

        if (token.getExpiresAt().isBefore(Instant.now())) {
            token.setUsed(true);
            passwordResetTokenRepository.save(token);
            throw new IllegalArgumentException("This password reset link has expired. Please request a new one.");
        }

        User user = token.getUser();
        if (user == null || !user.isActive()) {
            throw new IllegalArgumentException("Invalid or expired password reset link.");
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

    private String sha256Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to hash reset token", e);
        }
    }

    private String extractLast10Digits(String phone) {
        if (phone == null) return "";
        String rawPhone = phone.replaceAll("[^0-9]", "");
        return rawPhone.length() >= 10 ? rawPhone.substring(rawPhone.length() - 10) : rawPhone;
    }

    private boolean allowHourlyResetEmail(String cleanEmail) {
        Instant oneHourAgo = Instant.now().minusSeconds(3600);
        if (resetEmailTimestamps.size() > 1000) {
            resetEmailTimestamps.entrySet().removeIf(entry -> {
                Deque<Instant> q = entry.getValue();
                synchronized (q) {
                    while (!q.isEmpty() && q.peekFirst().isBefore(oneHourAgo)) {
                        q.pollFirst();
                    }
                    return q.isEmpty();
                }
            });
        }
        Deque<Instant> timestamps = resetEmailTimestamps.computeIfAbsent(cleanEmail, k -> new ArrayDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(oneHourAgo)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= MAX_RESET_EMAILS_PER_HOUR) {
                return false;
            }
            timestamps.addLast(Instant.now());
            return true;
        }
    }
}
