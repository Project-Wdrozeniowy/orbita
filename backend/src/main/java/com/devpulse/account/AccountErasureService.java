package com.devpulse.account;

import com.devpulse.auth.session.SessionLifecycle;
import com.devpulse.common.util.PublicContent;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The permanent part of deleting an account (PWDRZ-223).
 *
 * <p>The account and everything that belongs only to it are deleted. Posts and
 * comments that hold other people's replies together are emptied and moved to
 * one shared placeholder, so nothing links them to the person or to each
 * other. The steps are described in {@code docs/guides/account-deletion.md}.
 */
@Service
@RequiredArgsConstructor
public class AccountErasureService {

    private final AccountErasureRepository repository;
    private final SessionLifecycle sessions;

    /**
     * Erases the account, whatever its state. It does not check whether a
     * deletion is due: a caller that has to check locks the account first, in
     * the same transaction.
     *
     * <p>All changes are made in one transaction. If it fails nothing has
     * changed and it can be run again; once it succeeded, running it again
     * does nothing.
     *
     * @return whether there was an account to erase
     * @throws IllegalArgumentException for the placeholder itself
     */
    @Transactional
    public boolean erase(long userId) {
        String username = repository.lock(userId).orElse(null);
        if (username == null) {
            return false;
        }
        if (username.equals(PublicContent.ERASED_ACCOUNT)) {
            throw new IllegalArgumentException("The placeholder of erased accounts cannot be erased");
        }
        long placeholder = repository.placeholder();
        sessions.endAll(userId);
        repository.clearTags(userId);
        repository.clearNotifications(userId);
        repository.clearEvents(userId);
        repository.removeVotes(userId);
        repository.clearComments(userId, placeholder);
        repository.clearPosts(userId, placeholder);
        repository.deleteAccount(userId);
        return true;
    }
}
