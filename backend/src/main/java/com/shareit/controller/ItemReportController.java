package com.shareit.controller;

import com.shareit.dto.ItemReportRequestDto;
import com.shareit.dto.ItemReportResponseDto;
import com.shareit.service.ItemReportService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping({"/api/items", "/items"})
@RequiredArgsConstructor
public class ItemReportController {

    private final ItemReportService itemReportService;

    @GetMapping("/{id}/report-status")
    public ResponseEntity<Map<String, Boolean>> getReportStatus(
            @PathVariable Long id,
            @AuthenticationPrincipal UserDetails userDetails) {
        boolean reported = userDetails != null && itemReportService.hasUserReported(id, userDetails.getUsername());
        return ResponseEntity.ok(Map.of("alreadyReported", reported));
    }

    @PostMapping("/{id}/report")
    public ResponseEntity<ItemReportResponseDto> reportItem(
            @PathVariable Long id,
            @Valid @RequestBody ItemReportRequestDto dto,
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(itemReportService.reportItem(id, dto, userDetails.getUsername()));
    }
}
