package com.devpulse.user.controller;

import com.devpulse.common.dto.PagedResponse;
import com.devpulse.user.dto.FollowStateDto;
import com.devpulse.user.dto.UserSummaryDto;
import com.devpulse.user.service.AuthorFollowService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for following authors; the rules are documented on
 * {@link AuthorFollowService}. Every operation requires authentication.
 */
@Tag(name = "Users – Follows", description = "Follow authors and list the authors you follow")
@RestController
@RequestMapping("/users")
@RequiredArgsConstructor
public class AuthorFollowController {

    private final AuthorFollowService followService;

    @Operation(summary = "Get whether I follow an author",
            description = "Always false for the caller's own account.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Current state"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "404", description = "No active account with this username, so it cannot be followed")
    })
    @GetMapping("/{username}/follow")
    public ResponseEntity<FollowStateDto> getFollowState(
            @Parameter(description = "Username of the author", example = "johndoe") @PathVariable String username) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new FollowStateDto(followService.isFollowing(username)));
    }

    @Operation(summary = "Follow an author", description = "Repeating it is safe.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "The caller follows the author"),
        @ApiResponse(responseCode = "400", description = "The caller's own account"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "403", description = "Invalid CSRF token"),
        @ApiResponse(responseCode = "404", description = "No active account with this username")
    })
    @PutMapping("/{username}/follow")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void followAuthor(
            @Parameter(description = "Username of the author", example = "johndoe") @PathVariable String username) {
        followService.follow(username);
    }

    @Operation(summary = "Unfollow an author",
            description = "Repeating it is safe. It also works for an author who is not available any more.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "The caller does not follow the author"),
        @ApiResponse(responseCode = "401", description = "Not authenticated"),
        @ApiResponse(responseCode = "403", description = "Invalid CSRF token")
    })
    @DeleteMapping("/{username}/follow")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unfollowAuthor(
            @Parameter(description = "Username of the author", example = "johndoe") @PathVariable String username) {
        followService.unfollow(username);
    }

    @Operation(summary = "List the authors I follow",
            description = "Authors with an active account, most recently followed first. Discussions the caller "
                    + "watches are not part of it; see GET /users/me/subscriptions.",
            security = @SecurityRequirement(name = "sessionAuth"))
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Followed authors returned"),
        @ApiResponse(responseCode = "400", description = "Invalid pagination"),
        @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @GetMapping("/me/follows")
    public PagedResponse<UserSummaryDto> listFollowedAuthors(
            @Parameter(description = "Page number (0-based)", example = "0") @RequestParam(defaultValue = "0") int page,
            @Parameter(description = "Page size, 1 to 50", example = "20") @RequestParam(defaultValue = "20") int size) {
        return followService.myFollows(page, size);
    }
}
