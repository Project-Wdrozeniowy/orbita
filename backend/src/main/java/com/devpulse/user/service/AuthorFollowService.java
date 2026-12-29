package com.devpulse.user.service;

import com.devpulse.auth.entity.User;
import com.devpulse.auth.entity.UserStatus;
import com.devpulse.auth.repository.UserRepository;
import com.devpulse.auth.util.AuthenticatedUserResolver;
import com.devpulse.common.dto.PagedResponse;
import com.devpulse.exception.AppException;
import com.devpulse.user.dto.UserSummaryDto;
import com.devpulse.user.repository.AuthorFollowRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The authors a member follows (PWDRZ-227).
 *
 * <p>A follow belongs to the follower: every operation works on the caller's
 * own relations, and nobody else can read them. Only an explicit request
 * creates one; watching or joining a discussion does not.
 *
 * <p>Only active accounts can be followed. When a followed account stops being
 * active it leaves the list, the relation stays stored, and the author is
 * listed again once the account is active. Deleting either account deletes the
 * relation.
 */
@Service
@RequiredArgsConstructor
public class AuthorFollowService {

    public static final int MAX_PAGE_SIZE = 50;

    private final AuthorFollowRepository follows;
    private final UserRepository users;
    private final AuthenticatedUserResolver currentUser;

    /**
     * Whether the caller follows the author; always false for the caller's own account.
     *
     * @throws AppException HTTP 404 if there is no active account with this username
     */
    @Transactional(readOnly = true)
    public boolean isFollowing(String username) {
        return follows.existsByFollowerIdAndAuthorId(currentUser.currentUser().getId(), available(username).getId());
    }

    /**
     * Follows the author; following again changes nothing.
     *
     * @throws AppException HTTP 400 for the caller's own account; HTTP 404 if
     *                      there is no active account with this username
     */
    @Transactional
    public void follow(String username) {
        User caller = currentUser.currentUser();
        User author = available(username);
        if (author.getId().equals(caller.getId())) {
            throw new AppException("You cannot follow yourself", HttpStatus.BAD_REQUEST);
        }
        follows.follow(caller.getId(), author.getId());
    }

    /** Stops following; does nothing when the caller does not follow that username, whatever its state. */
    @Transactional
    public void unfollow(String username) {
        follows.unfollow(currentUser.currentUser().getId(), username);
    }

    /**
     * The active authors the caller follows, most recently followed first.
     *
     * @throws AppException HTTP 400 if the page or size is out of range
     */
    @Transactional(readOnly = true)
    public PagedResponse<UserSummaryDto> myFollows(int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new AppException("page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE,
                    HttpStatus.BAD_REQUEST);
        }
        return PagedResponse.from(follows.findAuthorsFollowedBy(currentUser.currentUser().getId(), UserStatus.ACTIVE,
                PageRequest.of(page, size)), UserSummaryDto::from);
    }

    private User available(String username) {
        return users.findByUsername(username)
                .filter(user -> user.getStatus() == UserStatus.ACTIVE)
                .orElseThrow(() -> new AppException("Author not available", HttpStatus.NOT_FOUND));
    }
}
