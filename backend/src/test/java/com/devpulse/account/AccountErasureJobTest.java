package com.devpulse.account;

import com.devpulse.auth.repository.UserRepository;
import com.devpulse.common.util.PublicContent;
import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@MigratedSchemaTest
@ExtendWith(OutputCaptureExtension.class)
class AccountErasureJobTest extends AccountApiTestBase {

    @Autowired private AccountErasureQueue queue;
    @Autowired private AccountErasureJob job;
    @Autowired private AccountErasureAttempt attempt;
    @Autowired private UserRepository users;
    @Autowired private TransactionTemplate transactions;

    @AfterEach
    void removeErasedAccountFixture() {
        jdbc.update("DELETE FROM users WHERE username = ?", PublicContent.ERASED_ACCOUNT);
    }

    @Test
    void erasesDueAccountsAndLeavesFutureRequestsUntouched() throws Exception {
        long due = userId(ownerName);
        String futureName = "future-" + run;
        register(futureName);
        long future = userId(futureName);
        String slug = createPost(owner, "Due " + run, false);
        long postId = postId(slug);
        comment(other, slug, "retained reply " + run, null);
        setDeadline(due, now().minusHours(2));
        setDeadline(future, now().plusDays(1));

        try {
            assertThat(job.status().due()).isEqualTo(1);
            assertThat(job.status().oldestAgeSeconds()).isGreaterThanOrEqualTo(7200);
            job.scheduledErasure();
            assertThat(users.existsById(due)).isFalse();
            assertThat(users.existsById(future)).isTrue();
            assertThat(job.status().due()).isZero();
            assertThat(new Browser().read("/forum/posts/" + slug).getStatus()).isEqualTo(410);
            assertThat(new Browser().read("/forum/posts/" + slug + "/comments").getContentAsString())
                    .contains("retained reply " + run).doesNotContain("Due " + run, ownerName);
        } finally {
            jdbc.update("DELETE FROM posts WHERE id = ?", postId);
        }
    }

    @Test
    void rechecksACancellationAfterFindingTheCandidate() throws Exception {
        long id = userId(ownerName);
        requestDeletion();
        var candidates = queue.page(now().plusDays(15), null, 10);
        assertThat(candidates).anyMatch(candidate -> candidate.id() == id);
        assertThat(new Browser().write(post("/auth/deletion-cancellation"), credentials(PASSWORD)).getStatus())
                .isEqualTo(204);

        assertThat(attempt.eraseDue(id)).isFalse();
        assertThat(users.findById(id).orElseThrow().getDeletionDeadline()).isNull();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void competingWorkersEraseTheSameAccountOnlyOnce(boolean manualWorker) throws Exception {
        long id = userId(ownerName);
        setDeadline(id, now().minusHours(1));
        var running = new CountDownLatch(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var attempts = transactions.execute(status -> {
                assertThat(users.lockById(id)).isPresent();
                var first = executor.submit(() -> {
                    running.countDown();
                    return manualWorker ? attempt.eraseImmediately(id)
                            : job.runDue(AccountErasureJob.Source.SCHEDULED).erased() == 1;
                });
                var scheduled = executor.submit(() -> {
                    running.countDown();
                    return job.runDue(AccountErasureJob.Source.SCHEDULED).erased() == 1;
                });
                try {
                    assertThat(running.await(3, TimeUnit.SECONDS)).isTrue();
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(interrupted);
                }
                assertThat(first.isDone()).isFalse();
                assertThat(scheduled.isDone()).isFalse();
                return List.of(first, scheduled);
            });
            assertThat(List.of(attempts.get(0).get(10, TimeUnit.SECONDS),
                    attempts.get(1).get(10, TimeUnit.SECONDS))).containsExactlyInAnyOrder(true, false);
            assertThat(users.existsById(id)).isFalse();
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void anInterruptedErasureRemainsDueAndDoesNotStopTheRestOfTheCycle(CapturedOutput output) {
        long fails = userId(ownerName);
        long succeeds = userId(otherName);
        setDeadline(fails, now().minusHours(2));
        setDeadline(succeeds, now().minusHours(1));
        jdbc.execute("CREATE FUNCTION interrupt_due_erasure() RETURNS trigger LANGUAGE plpgsql AS "
                + "$$ BEGIN RAISE EXCEPTION 'private-diagnostic'; END $$");
        try {
            jdbc.execute("CREATE TRIGGER interrupt_due_erasure BEFORE DELETE ON users FOR EACH ROW "
                    + "WHEN (OLD.id = " + fails + ") EXECUTE FUNCTION interrupt_due_erasure()");
            var first = job.runDue(AccountErasureJob.Source.SCHEDULED);
            assertThat(first.successful()).isFalse();
            assertThat(first.failed()).isEqualTo(1);
            assertThat(first.erased()).isEqualTo(1);
            assertThat(first.backlog().due()).isEqualTo(1);
            assertThat(users.existsById(fails)).isTrue();
            assertThat(users.existsById(succeeds)).isFalse();
            assertThat(output.getAll()).contains("erased=1 skipped=0 failed=1 due=1")
                    .doesNotContain("private-diagnostic", ownerName, otherName);
        } finally {
            jdbc.execute("DROP TRIGGER IF EXISTS interrupt_due_erasure ON users");
            jdbc.execute("DROP FUNCTION interrupt_due_erasure()");
        }

        var retry = job.runDue(AccountErasureJob.Source.OPERATOR);
        assertThat(retry.successful()).isTrue();
        assertThat(retry.erased()).isEqualTo(1);
        assertThat(retry.backlog().due()).isZero();
    }

    @Test
    void processesMoreThanOnePageOfIdenticalDeadlines() {
        String prefix = "page-" + run + "-";
        int candidates = AccountErasureJob.PAGE_SIZE + 1;
        jdbc.update("""
                INSERT INTO users (username, email, password_hash, status, deletion_deadline)
                SELECT concat(?, n), concat(?, n, '@example.test'), '!', 'DEACTIVATED', ?
                FROM generate_series(1, ?) n
                """, prefix, prefix, now().minusHours(1), candidates);
        try {
            assertThat(job.status().due()).isEqualTo(candidates);
            var cycle = job.runDue(AccountErasureJob.Source.OPERATOR);
            assertThat(cycle.successful()).isTrue();
            assertThat(cycle.erased()).isEqualTo(candidates);
            assertThat(cycle.backlog().due()).isZero();
        } finally {
            jdbc.update("DELETE FROM users WHERE username LIKE ?", prefix + "%");
        }
    }

    @Test
    void emergencyErasureCanEraseAUserWithoutARequest() {
        long id = userId(ownerName);
        assertThat(attempt.eraseImmediately(id)).isTrue();
        assertThat(attempt.eraseImmediately(id)).isFalse();
    }

    private long userId(String username) {
        return users.findByUsername(username).orElseThrow().getId();
    }

    private void setDeadline(long userId, OffsetDateTime deadline) {
        jdbc.update("UPDATE users SET status = 'DEACTIVATED', deletion_deadline = ? WHERE id = ?", deadline, userId);
    }

    private static OffsetDateTime now() {
        return OffsetDateTime.now(ZoneOffset.UTC);
    }
}
