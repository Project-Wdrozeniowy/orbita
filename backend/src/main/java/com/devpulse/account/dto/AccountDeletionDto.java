package com.devpulse.account.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.OffsetDateTime;

@Schema(description = "A pending account deletion")
public record AccountDeletionDto(
        @Schema(description = "UTC instant, 14 days after confirmation, from which the deletion can no longer be cancelled",
                example = "2026-04-03T10:15:30.123Z") OffsetDateTime deletionDeadline) {
}
