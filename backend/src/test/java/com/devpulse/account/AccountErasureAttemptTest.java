package com.devpulse.account;

import com.devpulse.auth.entity.User;
import com.devpulse.auth.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountErasureAttemptTest {

    private static final Instant DEADLINE = Instant.parse("2026-04-03T10:15:30.123Z");
    private static final long ID = 9;

    @Mock private UserRepository users;
    @Mock private AccountErasureService erasure;
    @Mock private JdbcTemplate jdbc;
    private User user;

    @BeforeEach
    void setUp() {
        user = User.builder().id(ID).deletionDeadline(DEADLINE.atOffset(ZoneOffset.UTC)).build();
    }

    @Test
    void startsErasureAtTheDeadline() {
        when(users.lockById(ID)).thenReturn(Optional.of(user));
        when(erasure.erase(ID)).thenReturn(true);

        assertThat(at(DEADLINE).eraseDue(ID)).isTrue();
    }

    @Test
    void skipsARequestStillInsideTheCancellationWindow() {
        when(users.lockById(ID)).thenReturn(Optional.of(user));

        assertThat(at(DEADLINE.minusMillis(1)).eraseDue(ID)).isFalse();
        verifyNoInteractions(erasure);
    }

    @Test
    void skipsARequestCancelledAfterSelection() {
        user.setDeletionDeadline(null);
        when(users.lockById(ID)).thenReturn(Optional.of(user));

        assertThat(at(DEADLINE).eraseDue(ID)).isFalse();
        verifyNoInteractions(erasure);
    }

    @Test
    void skipsAnAccountThatHasAlreadyBeenErased() {
        when(users.lockById(ID)).thenReturn(Optional.empty());

        assertThat(at(DEADLINE).eraseDue(ID)).isFalse();
        verifyNoInteractions(erasure);
    }

    @Test
    void emergencyErasureCanProceedBeforeTheDeadline() {
        when(erasure.erase(ID)).thenReturn(true);

        assertThat(at(DEADLINE.minusMillis(1)).eraseImmediately(ID)).isTrue();
        verifyNoInteractions(users);
    }

    private AccountErasureAttempt at(Instant now) {
        return new AccountErasureAttempt(users, erasure, jdbc, Clock.fixed(now, ZoneOffset.UTC));
    }
}
