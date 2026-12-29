package com.devpulse.account.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Confirmation of an account deletion request")
public record RequestAccountDeletionRequest(
        @NotBlank @Schema(description = "The account's current password") String currentPassword) {
}
