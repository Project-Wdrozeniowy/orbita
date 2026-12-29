package com.devpulse.account;

import com.devpulse.config.SchedulingConfig;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.context.support.TestPropertySourceUtils;

import java.time.Clock;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AccountErasureSchedulingTest {

    @Test
    void routesErasureAndOrdinaryJobsToDifferentThreads() throws Exception {
        var erasureThread = new CompletableFuture<String>();
        var queue = mock(AccountErasureQueue.class);
        when(queue.page(any(), isNull(), eq(AccountErasureJob.PAGE_SIZE))).thenAnswer(call -> {
            erasureThread.complete(Thread.currentThread().getName());
            return List.of();
        });
        when(queue.backlog(any())).thenReturn(new AccountErasureQueue.Backlog(0, 0));
        var probe = new OrdinaryJob();
        try (var context = new AnnotationConfigApplicationContext()) {
            TestPropertySourceUtils.addInlinedPropertiesToEnvironment(context, "app.account-erasure.cron=* * * * * *");
            context.register(SchedulingConfig.class);
            context.registerBean(AccountErasureJob.class,
                    () -> new AccountErasureJob(queue, mock(AccountErasureAttempt.class), Clock.systemUTC()));
            context.registerBean(OrdinaryJob.class, () -> probe);
            context.refresh();

            assertThat(erasureThread.get(6, TimeUnit.SECONDS)).startsWith("account-erasure-");
            assertThat(probe.thread.get(6, TimeUnit.SECONDS)).startsWith("scheduled-job-");
        }
    }

    static class OrdinaryJob {
        private final CompletableFuture<String> thread = new CompletableFuture<>();

        @Scheduled(fixedDelay = 60_000)
        public void run() {
            thread.complete(Thread.currentThread().getName());
        }
    }
}
