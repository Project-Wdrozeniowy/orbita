package com.devpulse;

import com.devpulse.account.AccountErasureCommand;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.util.Arrays;

/**
 * Main entry point for the DevPulse Backend application.
 *
 * <p>Starts the Spring Boot container and auto-scans all components
 * in the {@code com.devpulse} package and sub-packages.
 */
@SpringBootApplication
public class BackendApplication {

    /**
     * Application entry point.
     *
     * @param args command-line arguments passed to Spring
     */
    public static void main(String[] args) {
        if (args.length > 0 && AccountErasureCommand.NAME.equals(args[0])) {
            System.exit(AccountErasureCommand.execute(Arrays.copyOfRange(args, 1, args.length)));
            return;
        }
        SpringApplication.run(BackendApplication.class, args);
    }
}
