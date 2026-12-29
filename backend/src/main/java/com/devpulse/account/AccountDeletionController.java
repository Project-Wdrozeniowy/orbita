package com.devpulse.account;

import com.devpulse.account.dto.AccountDeletionDto;
import com.devpulse.account.dto.RequestAccountDeletionRequest;
import com.devpulse.auth.dto.AuthRequest;
import com.devpulse.auth.session.SessionLifecycle;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Requesting the deletion of the own account, and cancelling it while signed out. */
@RestController
@RequiredArgsConstructor
public class AccountDeletionController {

    private final AccountDeletionService deletions;
    private final SessionLifecycle sessions;

    @Operation(summary = "Request the deletion of the own account", tags = "Users",
            security = @SecurityRequirement(name = "sessionAuth"),
            description = "Hides the profile, the public analytics and everything the account wrote, and ends all its "
                    + "sessions, this one included. Replies by other people stay readable. The request can be "
                    + "cancelled for 14 days with POST /auth/deletion-cancellation; signing in does not cancel it.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Deletion pending; session cookie cleared"),
        @ApiResponse(responseCode = "400", description = "Validation error or wrong current password"),
        @ApiResponse(responseCode = "401", description = "Unauthorized")
    })
    @PostMapping("/users/me/deletion")
    public AccountDeletionDto requestAccountDeletion(@Valid @RequestBody RequestAccountDeletionRequest input,
                                                     HttpServletRequest request, HttpServletResponse response) {
        AccountDeletionDto pending = deletions.request(input.currentPassword());
        sessions.logout(request, response);
        response.setHeader("Cache-Control", "no-store");
        return pending;
    }

    @Operation(summary = "Cancel a pending account deletion", tags = "Auth",
            description = "For the signed-out owner. Restores the account as it was before the request, without signing "
                    + "in. The account's state is reported only for correct credentials.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Deletion cancelled; the owner can sign in again"),
        @ApiResponse(responseCode = "400", description = "Validation error"),
        @ApiResponse(responseCode = "401", description = "Authentication failed"),
        @ApiResponse(responseCode = "409", description = "No account deletion is pending"),
        @ApiResponse(responseCode = "410", description = "The deadline has passed; the deletion is final")
    })
    @PostMapping("/auth/deletion-cancellation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelAccountDeletion(@Valid @RequestBody AuthRequest input) {
        deletions.cancel(input);
    }
}
