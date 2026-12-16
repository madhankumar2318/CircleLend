package com.shareit.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ItemReportRequestDto {

    @NotBlank(message = "Please select a reason for reporting.")
    @Size(max = 40, message = "Invalid reason.")
    private String reason;

    @NotBlank(message = "Please describe the problem in additional details.")
    @Size(max = 300, message = "Details must be 300 characters or fewer.")
    private String details;
}
