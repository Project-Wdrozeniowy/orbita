package com.devpulse.common.validation;

/** The length of a new password: one rule for registration and password change. */
public final class PasswordPolicy {

    /** In characters. */
    public static final int MIN_LENGTH = 8;

    /** In UTF-8 bytes: BCrypt cannot hash a longer password. */
    public static final int MAX_BYTES = 72;

    /** Explains the byte limit in the contract, where {@code maxLength} counts characters. */
    public static final String DESCRIPTION = "At least " + MIN_LENGTH + " characters and at most " + MAX_BYTES
            + " bytes in UTF-8, where a character outside ASCII takes 2 to 4 bytes";

    private PasswordPolicy() {
    }
}
