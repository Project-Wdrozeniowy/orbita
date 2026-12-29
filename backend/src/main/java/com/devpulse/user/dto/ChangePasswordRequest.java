package com.devpulse.user.dto;

import com.devpulse.common.validation.MaxUtf8Bytes;
import com.devpulse.common.validation.PasswordPolicy;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Request payload for {@code POST /users/me/password}.
 *
 * <p>The current password is required as a re-authentication step;
 * the new password is bound by the same {@link PasswordPolicy} as registration.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ChangePasswordRequest {

    @NotBlank
    private String currentPassword;

    @NotBlank
    @Size(min = PasswordPolicy.MIN_LENGTH, max = PasswordPolicy.MAX_BYTES)
    @MaxUtf8Bytes(PasswordPolicy.MAX_BYTES)
    @Schema(description = PasswordPolicy.DESCRIPTION)
    private String newPassword;
}
