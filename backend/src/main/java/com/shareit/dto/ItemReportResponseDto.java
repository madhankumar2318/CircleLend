package com.shareit.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ItemReportResponseDto {
    private String outcome;     // KEPT_GENUINE, REMOVED_BY_AI, HIDDEN_BY_AI, FLAGGED_UNCERTAIN
    private String message;     // User-facing explanation
    private boolean itemRemoved;
    private boolean itemHidden;
    private boolean alreadyReported;
}
