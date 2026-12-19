package com.devpulse.account;

import com.devpulse.auth.dto.AuthRequest;
import com.devpulse.auth.entity.User;
import com.devpulse.auth.entity.UserStatus;
import com.devpulse.auth.repository.UserRepository;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.exception.AppException;
import com.devpulse.forum.repository.TagRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/** The 14-day window on a controlled clock (PWDRZ-222). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AccountDeletionServiceTest {

    private static final Instant CONFIRMED = Instant.parse("2026-03-20T10:15:30.123Z");
    private static final Instant DEADLINE = Instant.parse("2026-04-03T10:15:30.123Z");

    @Mock private UserRepository users;
    @Mock private TagRepository tags;
    @Mock private PasswordEncoder passwords;
    @Mock private AuthenticatedUserResolver currentUser;
    @Mock private jakarta.persistence.EntityManager entityManager;
    private User user;

    @BeforeEach
    void setUp() {
        user = User.builder().id(1L).username("alice").passwordHash("hash").build();
        when(currentUser.currentUser()).thenReturn(user);
        when(users.lockById(1L)).thenReturn(Optional.of(user));
        when(users.lockByUsername("alice")).thenReturn(Optional.of(user));
        when(passwords.matches("secret", "hash")).thenReturn(true);
    }

    @Test
    void theDeadlineIsFourteenDaysAfterConfirmationInUtc() {
        assertThat(at(CONFIRMED).request("secret").deletionDeadline()).isEqualTo(DEADLINE.atOffset(ZoneOffset.UTC));
        assertThat(user.getStatus()).isEqualTo(UserStatus.DEACTIVATED);
        assertThat(user.getAuthVersion()).isEqualTo(1);
    }

    /** Only a request already past the session check when the first one commits can get here. */
    @Test
    void aRepeatKeepsTheFirstDeadline() {
        at(CONFIRMED).request("secret");
        var repeated = at(CONFIRMED.plus(Duration.ofDays(3))).request("secret");
        assertThat(repeated.deletionDeadline().toInstant()).isEqualTo(DEADLINE);
        assertThat(user.getAuthVersion()).isEqualTo(1);
    }

    @Test
    void cancellationWorksUntilTheInstantBeforeTheDeadline() {
        at(CONFIRMED).request("secret");
        at(DEADLINE.minusMillis(1)).cancel(credentials("secret"));
        assertThat(user.getStatus()).isEqualTo(UserStatus.ACTIVE);
        assertThat(user.getDeletionDeadline()).isNull();
    }

    @Test
    void cancellationIsUnavailableFromTheDeadlineOn() {
        at(CONFIRMED).request("secret");
        assertStatus(() -> at(DEADLINE).cancel(credentials("secret")), HttpStatus.GONE);
        assertStatus(() -> at(DEADLINE.plus(Duration.ofDays(30))).cancel(credentials("secret")), HttpStatus.GONE);
        assertThat(user.getStatus()).isEqualTo(UserStatus.DEACTIVATED);
        assertThat(user.getDeletionDeadline()).isNotNull();
    }

    @Test
    void aNewRequestAfterCancellationStartsANewWindow() {
        at(CONFIRMED).request("secret");
        at(CONFIRMED.plus(Duration.ofDays(2))).cancel(credentials("secret"));
        assertThat(at(CONFIRMED.plus(Duration.ofDays(5))).request("secret").deletionDeadline().toInstant())
                .isEqualTo(DEADLINE.plus(Duration.ofDays(5)));
    }

    @Test
    void wrongCredentialsChangeNothing() {
        assertStatus(() -> at(CONFIRMED).request("wrong"), HttpStatus.BAD_REQUEST);
        assertThat(user.getStatus()).isEqualTo(UserStatus.ACTIVE);
        assertThatThrownBy(() -> at(CONFIRMED).cancel(credentials("wrong"))).isInstanceOf(BadCredentialsException.class);
        AuthRequest unknown = credentials("secret");
        unknown.setUsername("nobody");
        assertThatThrownBy(() -> at(CONFIRMED).cancel(unknown)).isInstanceOf(BadCredentialsException.class);
    }

    @Test
    void anAccountThatVanishedOrWasBannedCannotRequestDeletion() {
        user.setStatus(UserStatus.BANNED);
        assertStatus(() -> at(CONFIRMED).request("secret"), HttpStatus.UNAUTHORIZED);
        when(users.lockById(1L)).thenReturn(Optional.empty());
        assertStatus(() -> at(CONFIRMED).request("secret"), HttpStatus.UNAUTHORIZED);
    }

    @Test
    void thereMustBeARequestToCancel() {
        assertStatus(() -> at(CONFIRMED).cancel(credentials("secret")), HttpStatus.CONFLICT);
    }

    private AccountDeletionService at(Instant now) {
        return new AccountDeletionService(users, tags, passwords, currentUser, entityManager,
                Clock.fixed(now, ZoneOffset.UTC));
    }

    private static AuthRequest credentials(String password) {
        AuthRequest request = new AuthRequest();
        request.setUsername("alice");
        request.setPassword(password);
        return request;
    }

    private static void assertStatus(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, HttpStatus status) {
        assertThatThrownBy(call).isInstanceOfSatisfying(AppException.class,
                failure -> assertThat(failure.getStatus()).isEqualTo(status));
    }
}
