package com.devpulse.auth.dto;

import com.devpulse.common.validation.MaxUtf8Bytes;
import com.devpulse.common.validation.PasswordPolicy;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import static com.devpulse.common.validation.ValidationPatterns.NOT_BLANK;

/**
 * DTO for a new user registration request.
 *
 * <p>Used by {@code POST /auth/register}. All fields except {@code displayName}
 * are required; every field is validated via Bean Validation before being
 * passed to the service.
 *
 * <p>Example JSON request:
 * <pre>
 * {
 *   "username":    "ivan_petrov",
 *   "email":       "ivan@example.com",
 *   "password":    "Secret123!",
 *   "displayName": "Ivan Petrov"
 * }
 * </pre>
 */
@Data
public class RegisterRequest {

    /**
     * Username — unique in the system, publicly visible.
     * Allowed length: 3–50 characters.
     */
    @NotBlank
    @Size(min = 3, max = 50)
    private String username;

    /**
     * Email address — unique in the system.
     * Format is validated via {@link Email}.
     */
    @NotBlank
    @Email
    @Size(max = 100)
    @Schema(format = "email")
    private String email;

    /**
     * Plain-text password — hashed with BCrypt before being stored.
     * Its length is limited by {@link PasswordPolicy}.
     */
    @NotBlank
    @Size(min = PasswordPolicy.MIN_LENGTH, max = PasswordPolicy.MAX_BYTES)
    @MaxUtf8Bytes(PasswordPolicy.MAX_BYTES)
    @Schema(description = PasswordPolicy.DESCRIPTION)
    private String password;

    /**
     * Public display name, up to 100 characters. Optional: without it the
     * user has no display name and clients show the username instead.
     */
    @Size(max = 100)
    @Pattern(regexp = NOT_BLANK, message = "must not be blank")
    @Schema(description = "Public display name; omit it to show the username instead", example = "Ivan Petrov")
    private String displayName;
}
