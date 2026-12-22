package com.shareit.service;

import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.HtmlUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class PasswordResetMailService {

    private final ObjectProvider<JavaMailSender> mailSenderProvider;

    @Value("${spring.mail.username:}")
    private String mailUsername;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    @Value("${brevo.api-key:}")
    private String brevoApiKey;

    @Value("${app.frontend-url:https://share-it-ashen.vercel.app}")
    private String frontendUrl;

    public boolean isConfigured() {
        boolean hasBrevo = brevoApiKey != null && !brevoApiKey.isBlank()
                && mailUsername != null && !mailUsername.isBlank();
        boolean hasSmtp = mailSenderProvider.getIfAvailable() != null
                && mailUsername != null && !mailUsername.isBlank()
                && mailPassword != null && !mailPassword.isBlank();
        return hasBrevo || hasSmtp;
    }

    public void sendPasswordResetEmail(String recipientEmail, String fullName, String rawToken) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Password reset email service is not configured on the server yet. Please contact support."
            );
        }

        String baseUrl = frontendUrl.endsWith("/")
                ? frontendUrl.substring(0, frontendUrl.length() - 1)
                : frontendUrl;
        String resetUrl = baseUrl + "/reset-password?token=" + URLEncoder.encode(rawToken, StandardCharsets.UTF_8);
        String displayName = (fullName != null && !fullName.isBlank()) ? fullName.trim() : "Neighbor";
        String safeName = HtmlUtils.htmlEscape(displayName);
        String safeUrl = HtmlUtils.htmlEscape(resetUrl);

        String plainText = "Hi " + displayName + ",\n\n"
                + "We received a request to reset your CircleLend password.\n"
                + "Open the link below within 15 minutes to set a new password (single-use):\n\n"
                + resetUrl + "\n\n"
                + "If you did not request a password reset, you can safely ignore this email.\n"
                + "— CircleLend Support";

        String html = "<div style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8fafc; color: #0f172a;\">"
                + "<div style=\"background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px;\">"
                + "<h2 style=\"margin: 0 0 8px; color: #0f172a; font-size: 22px;\">Circle<span style=\"color: #059669;\">Lend</span></h2>"
                + "<p style=\"margin: 0 0 18px; color: #64748b; font-size: 13px;\">Community Borrowing &amp; Lending</p>"
                + "<p style=\"margin: 0 0 14px; font-size: 15px; line-height: 1.5;\">Hi <strong>" + safeName + "</strong>,</p>"
                + "<p style=\"margin: 0 0 22px; font-size: 14px; line-height: 1.6; color: #334155;\">"
                + "We received a request to reset your CircleLend password. Click the button below to choose a new password. "
                + "This link expires in <strong>15 minutes</strong> and can only be used once.</p>"
                + "<div style=\"text-align: center; margin: 24px 0;\">"
                + "<a href=\"" + safeUrl + "\" style=\"display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 26px; border-radius: 12px;\">Reset Password</a>"
                + "</div>"
                + "<p style=\"margin: 0 0 10px; font-size: 12px; color: #64748b; line-height: 1.5;\">"
                + "If the button does not work, copy and paste this link into your browser:</p>"
                + "<p style=\"margin: 0 0 18px; font-size: 12px; word-break: break-all; color: #059669;\">" + safeUrl + "</p>"
                + "<hr style=\"border: none; border-top: 1px solid #e2e8f0; margin: 18px 0;\"/>"
                + "<p style=\"margin: 0; font-size: 12px; color: #94a3b8;\">"
                + "If you did not request a password reset, you can safely ignore this email.</p>"
                + "</div></div>";

        if (brevoApiKey != null && !brevoApiKey.isBlank()) {
            sendViaBrevoHttps(recipientEmail, safeName, plainText, html);
            return;
        }

        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            throw new IllegalStateException("Email sender is unavailable.");
        }
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(mailUsername, "CircleLend Support");
            helper.setReplyTo(mailUsername);
            helper.setTo(recipientEmail);
            helper.setSubject("Reset your CircleLend password");
            helper.setText(plainText, html);
            mailSender.send(message);
        } catch (Exception ex) {
            log.error("Failed to send password reset email via SMTP to {}: {}", recipientEmail, ex.getMessage());
            throw new IllegalStateException(
                    "Email server connection timed out or was blocked by hosting firewall. Configure BREVO_API_KEY for instant HTTPS email delivery."
            );
        }
    }

    private void sendViaBrevoHttps(String recipientEmail, String safeName, String plainText, String html) {
        try {
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(8000);
            factory.setReadTimeout(8000);
            RestTemplate restTemplate = new RestTemplate(factory);

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("api-key", brevoApiKey.trim());

            Map<String, Object> payload = Map.of(
                    "sender", Map.of("name", "CircleLend Support", "email", mailUsername.trim()),
                    "to", List.of(Map.of("email", recipientEmail, "name", safeName)),
                    "subject", "Reset your CircleLend password",
                    "textContent", plainText,
                    "htmlContent", html
            );

            ResponseEntity<String> res = restTemplate.postForEntity(
                    "https://api.brevo.com/v3/smtp/email",
                    new HttpEntity<>(payload, headers),
                    String.class
            );
            if (!res.getStatusCode().is2xxSuccessful()) {
                throw new IllegalStateException("Brevo API returned status " + res.getStatusCode());
            }
        } catch (Exception ex) {
            log.error("Failed to send password reset email via Brevo HTTPS to {}: {}", recipientEmail, ex.getMessage());
            throw new IllegalStateException("Unable to send password reset email right now. Please try again later.");
        }
    }
}
