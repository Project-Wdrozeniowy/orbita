package com.devpulse.account;

import com.devpulse.account.dto.AccountDeletionDto;
import com.devpulse.auth.dto.AuthRequest;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.entity.UserStatus;
import com.devpulse.auth.repository.UserRepository;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.exception.AppException;
import com.devpulse.forum.repository.TagRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Map;

/**
 * The reversible part of deleting an account (PWDRZ-222).
 *
 * <p>A request sets {@code users.deletion_deadline} and deactivates the
 * account. Readers of profiles and content check that column, so posts and
 * comments keep their own status and cancelling restores exactly what was
 * visible before. Only the tag counters are stored and have to be recounted.
 *
 * <p>From the deadline on the request is final, whether or not the erasure
 * has run yet.
 */
@Service
@RequiredArgsConstructor
public class AccountDeletionService {

    /** Time between the confirmation and the deadline. */
    public static final Duration CANCELLATION_WINDOW = Duration.ofDays(14);

    private final UserRepository users;
    private final TagRepository tags;
    private final PasswordEncoder passwords;
    private final AuthenticatedUserResolver currentUser;
    private final jakarta.persistence.EntityManager entityManager;
    private final Clock clock;

    /**
     * Starts the deletion of the caller's account and revokes all its
     * sessions. A repeated request returns the deadline already stored.
     *
     * @throws AppException HTTP 400 if the password is wrong; HTTP 401 if the
     *                      account is no longer active
     */
    @Transactional
    public AccountDeletionDto request(String currentPassword) {
        User user = users.lockById(currentUser.currentUser().getId())
                .orElseThrow(AccountDeletionService::notAuthenticated);
        // The request may have loaded the account before it got the lock.
        entityManager.refresh(user);
        if (!passwords.matches(currentPassword, user.getPasswordHash())) {
            throw new AppException("Current password is incorrect", HttpStatus.BAD_REQUEST,
                    Map.of("currentPassword", "Current password is incorrect"));
        }
        if (user.getDeletionDeadline() != null) {
            return new AccountDeletionDto(user.getDeletionDeadline().withOffsetSameInstant(ZoneOffset.UTC));
        }
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw notAuthenticated();
        }
        OffsetDateTime deadline = now().plus(CANCELLATION_WINDOW).atOffset(ZoneOffset.UTC);
        user.setDeletionDeadline(deadline);
        user.setStatus(UserStatus.DEACTIVATED);
        // Sessions opened before the request must stay revoked after a cancellation too.
        user.setAuthVersion(user.getAuthVersion() + 1);
        users.saveAndFlush(user);
        recountTags(user.getId());
        return new AccountDeletionDto(deadline);
    }

    /**
     * Cancels the pending deletion of the account with these credentials. It
     * does not sign the owner in.
     *
     * @throws BadCredentialsException if the credentials are wrong or the account was banned
     * @throws AppException            HTTP 409 if no deletion is pending; HTTP 410 from the deadline on
     */
    @Transactional
    public void cancel(AuthRequest credentials) {
        User user = users.lockByUsername(credentials.getUsername())
                .orElseThrow(AccountDeletionService::badCredentials);
        entityManager.refresh(user);
        if (!passwords.matches(credentials.getPassword(), user.getPasswordHash())
                || user.getStatus() == UserStatus.BANNED) {
            throw badCredentials();
        }
        if (user.getDeletionDeadline() == null) {
            throw new AppException("No account deletion is pending", HttpStatus.CONFLICT);
        }
        if (!now().isBefore(user.getDeletionDeadline().toInstant())) {
            throw new AppException("The deadline for cancelling the account deletion has passed", HttpStatus.GONE);
        }
        user.setDeletionDeadline(null);
        user.setStatus(UserStatus.ACTIVE);
        users.saveAndFlush(user);
        recountTags(user.getId());
    }

    /** Locks first: the recount then starts from a snapshot that has every earlier change of these tags. */
    private void recountTags(Long userId) {
        tags.lockUsedBy(userId);
        tags.recountUsedBy(userId);
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MILLIS);
    }

    private static AppException notAuthenticated() {
        return new AppException("Not authenticated", HttpStatus.UNAUTHORIZED);
    }

    private static BadCredentialsException badCredentials() {
        return new BadCredentialsException("Authentication failed");
    }
}
