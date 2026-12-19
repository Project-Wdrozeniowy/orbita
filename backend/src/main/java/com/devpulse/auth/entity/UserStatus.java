package com.devpulse.auth.entity;

/**
 * Lifecycle status of a user account, mirroring the PostgreSQL
 * {@code user_status} enum defined in migration V1.
 *
 * <p>The status is persisted so banned or deactivated accounts can be kept
 * without losing their history. Only active accounts can sign in or keep a
 * session.
 */
public enum UserStatus {

    /** Default — account is fully usable. */
    ACTIVE,

    /** Account was banned by a moderator or admin. */
    BANNED,

    /** Account was deactivated by its owner, for example while its deletion is pending. */
    DEACTIVATED
}
