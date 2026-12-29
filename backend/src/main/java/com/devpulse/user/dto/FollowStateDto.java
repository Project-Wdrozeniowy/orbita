package com.devpulse.user.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Whether the caller follows the author")
public record FollowStateDto(
        @Schema(description = "True while the caller follows the author",
                requiredMode = Schema.RequiredMode.REQUIRED) boolean following) {
}
