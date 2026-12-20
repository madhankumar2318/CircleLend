package com.shareit.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WishlistRequestDto {

    @NotBlank(message = "Title is required")
    @Size(min = 2, max = 150, message = "Title must be between 2 and 150 characters")
    private String title;

    @NotBlank(message = "Details & duration are required so neighbors know why and for how many days you need the item")
    @Size(min = 10, max = 2000, message = "Details & duration must be between 10 and 2000 characters")
    private String description;

    @NotBlank(message = "Category is required")
    @Size(max = 60, message = "Category cannot exceed 60 characters")
    private String category;

    @Size(max = 60, message = "Urgency cannot exceed 60 characters")
    private String urgency;

    @Size(max = 200, message = "Location cannot exceed 200 characters")
    private String location;

    @Pattern(regexp = "^$|^[1-9][0-9]{5}$", message = "PIN code must be a valid 6-digit Indian PIN code")
    private String pincode;

    @Size(max = 120, message = "State cannot exceed 120 characters")
    private String state;

    @Size(max = 120, message = "District cannot exceed 120 characters")
    private String district;

    @Size(max = 120, message = "Town cannot exceed 120 characters")
    private String town;
}
