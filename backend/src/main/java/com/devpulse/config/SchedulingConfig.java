package com.devpulse.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Runs the application's {@code @Scheduled} jobs, such as the retention of
 * opening details, on a thread of their own, so a slow job never delays the
 * WebSocket broker's scheduler. Each job takes its cron from a property,
 * where {@code -} turns it off; the test profile turns them off.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.scheduling.enabled", havingValue = "true", matchIfMissing = true)
public class SchedulingConfig {

    /** Spring resolves unqualified jobs by this bean name and routes qualified jobs separately. */
    @Bean
    public ThreadPoolTaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("scheduled-job-");
        return scheduler;
    }

    /** Erasure may wait for database locks and must not hold up WebSocket session validation. */
    @Bean
    public ThreadPoolTaskScheduler accountErasureScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(1);
        scheduler.setThreadNamePrefix("account-erasure-");
        return scheduler;
    }

}
