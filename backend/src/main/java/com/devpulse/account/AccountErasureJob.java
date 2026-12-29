package com.devpulse.account;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Component
@Slf4j
@RequiredArgsConstructor
class AccountErasureJob {

    static final int PAGE_SIZE = 100;
    private final AccountErasureQueue queue;
    private final AccountErasureAttempt attempt;
    private final Clock clock;

    enum Source { SCHEDULED, OPERATOR }

    record Cycle(long erased, long skipped, long failed, AccountErasureQueue.Backlog backlog) {
        boolean successful() {
            return failed == 0 && backlog != null;
        }
    }

    @Scheduled(cron = "${app.account-erasure.cron:0 5 * * * *}", zone = "UTC",
            scheduler = "accountErasureScheduler")
    public void scheduledErasure() {
        runDue(Source.SCHEDULED);
    }

    AccountErasureQueue.Backlog status() {
        return queue.backlog(now());
    }

    Cycle runDue(Source source) {
        long start = System.nanoTime();
        log.info("Account erasure cycle started source={}", source);
        OffsetDateTime cutoff = now();
        long erased = 0;
        long skipped = 0;
        long failed = 0;
        AccountErasureQueue.Candidate cursor = null;
        AccountErasureQueue.Backlog backlog = null;
        try {
            List<AccountErasureQueue.Candidate> page;
            do {
                page = queue.page(cutoff, cursor, PAGE_SIZE);
                for (var candidate : page) {
                    // A failed or concurrently removed row must not stop paging through the queue.
                    cursor = candidate;
                    try {
                        if (attempt.eraseDue(candidate.id())) {
                            erased++;
                        } else {
                            skipped++;
                        }
                    } catch (RuntimeException failure) {
                        failed++;
                    }
                }
            } while (page.size() == PAGE_SIZE);
            backlog = status();
        } catch (RuntimeException failure) {
            log.warn("Account erasure queue unavailable source={}", source);
        }
        var cycle = new Cycle(erased, skipped, failed, backlog);
        var event = cycle.successful() ? log.atInfo() : log.atWarn();
        event.log("Account erasure cycle finished source={} erased={} skipped={} failed={} due={} oldestAgeSeconds={} durationMs={}",
                source, erased, skipped, failed, backlog == null ? "unknown" : backlog.due(),
                backlog == null ? "unknown" : backlog.oldestAgeSeconds(),
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
        return cycle;
    }

    private OffsetDateTime now() {
        return clock.instant().atOffset(ZoneOffset.UTC);
    }
}
