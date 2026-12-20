package com.devpulse.account;

import com.devpulse.auth.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;

/** The eligibility check and erasure share one account lock and one commit. */
@Service
@RequiredArgsConstructor
class AccountErasureAttempt {

    private final UserRepository users;
    private final AccountErasureService erasure;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean eraseDue(long userId) {
        limitLockWait();
        var user = users.lockById(userId).orElse(null);
        if (user == null || user.getDeletionDeadline() == null
                || clock.instant().isBefore(user.getDeletionDeadline().toInstant())) {
            return false;
        }
        return erasure.erase(userId);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean eraseImmediately(long userId) {
        limitLockWait();
        return erasure.erase(userId);
    }

    private void limitLockWait() {
        jdbc.execute("SET LOCAL lock_timeout = '5s'");
    }
}
