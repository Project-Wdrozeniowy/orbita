package com.devpulse.account;

import com.devpulse.BackendApplication;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.JdbcTemplate;

/** Local operator entry point. The normal application does not expose it over HTTP. */
@Slf4j
public final class AccountErasureCommand {

    public static final String NAME = "account-erasure";
    private static final String CONFIRM = "--confirm-erasure";

    private AccountErasureCommand() {}

    public static int execute(String[] arguments) {
        Invocation invocation = parse(arguments);
        if (invocation == null) {
            System.err.println("Usage: account-erasure status <database> | run-due <database> | "
                    + "erase-account <database> <user-id> --confirm-erasure");
            return 2;
        }
        String databaseUrl = System.getenv("SPRING_DATASOURCE_URL");
        if (databaseUrl == null || !databaseUrl.startsWith("jdbc:postgresql://")) {
            System.err.println("Set SPRING_DATASOURCE_URL explicitly for the target PostgreSQL server.");
            return 2;
        }

        // Keep the normal bean wiring with the HTTP listener and application jobs disabled.
        try (var context = new SpringApplicationBuilder(BackendApplication.class).run(
                "--server.port=-1", "--app.scheduling.enabled=false", "--app.session-cleanup-cron=-",
                "--spring.flyway.enabled=false", "--spring.jpa.hibernate.ddl-auto=validate",
                "--spring.sql.init.mode=never", "--spring.datasource.url=" + databaseUrl)) {
            var jdbc = context.getBean(JdbcTemplate.class);
            if (!invocation.database().equals(jdbc.queryForObject("SELECT current_database()", String.class))) {
                System.err.println("The connected database does not match the requested database.");
                return 2;
            }
            return run(invocation, context.getBean(AccountErasureJob.class), context.getBean(AccountErasureAttempt.class));
        } catch (RuntimeException failure) {
            log.error("Account erasure command failed");
            return 1;
        }
    }

    private static int run(Invocation invocation, AccountErasureJob job, AccountErasureAttempt attempt) {
        return switch (invocation.operation()) {
            case STATUS -> {
                var backlog = job.status();
                System.out.printf("due=%d oldestAgeSeconds=%d%n", backlog.due(), backlog.oldestAgeSeconds());
                yield 0;
            }
            case RUN_DUE -> job.runDue(AccountErasureJob.Source.OPERATOR).successful() ? 0 : 1;
            case ERASE_ACCOUNT -> {
                boolean erased = attempt.eraseImmediately(invocation.userId());
                System.out.println(erased ? "Account erased." : "Account already absent.");
                yield 0;
            }
        };
    }

    static Invocation parse(String[] arguments) {
        if (arguments.length < 2 || arguments[1].isBlank()) {
            return null;
        }
        String database = arguments[1];
        if (arguments.length == 2) {
            return switch (arguments[0]) {
                case "status" -> new Invocation(Operation.STATUS, database, 0);
                case "run-due" -> new Invocation(Operation.RUN_DUE, database, 0);
                default -> null;
            };
        }
        if (arguments.length != 4 || !"erase-account".equals(arguments[0]) || !CONFIRM.equals(arguments[3])) {
            return null;
        }
        try {
            long id = Long.parseLong(arguments[2]);
            return id > 0 ? new Invocation(Operation.ERASE_ACCOUNT, database, id) : null;
        } catch (NumberFormatException invalidId) {
            return null;
        }
    }

    enum Operation { STATUS, RUN_DUE, ERASE_ACCOUNT }

    record Invocation(Operation operation, String database, long userId) {}
}
