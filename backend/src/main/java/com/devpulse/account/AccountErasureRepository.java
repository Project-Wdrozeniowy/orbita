package com.devpulse.account;

import com.devpulse.common.util.PublicContent;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** The statements of one account erasure, in the order {@link AccountErasureService} runs them. */
@Repository
@RequiredArgsConstructor
class AccountErasureRepository {

    private final NamedParameterJdbcTemplate jdbc;

    /** Locks the account and returns its username; empty when it does not exist. */
    Optional<String> lock(long userId) {
        return jdbc.queryForList("SELECT username FROM users WHERE id = :id FOR UPDATE", id(userId), String.class)
                .stream().findFirst();
    }

    /**
     * The id of the placeholder that takes over what has to stay, created on
     * first use. It has no valid password, its deadline never comes, and every
     * reader treats it like an account pending deletion. Its creation date keeps it out of registration statistics.
     */
    long placeholder() {
        var name = new MapSqlParameterSource("name", PublicContent.ERASED_ACCOUNT);
        jdbc.update("""
                INSERT INTO users (username, email, password_hash, status, deletion_deadline, created_at)
                VALUES (:name, :name, '!', 'DEACTIVATED', '9999-12-31T00:00:00Z', '1970-01-01T00:00:00Z')
                ON CONFLICT DO NOTHING
                """, name);
        return jdbc.queryForObject("SELECT id FROM users WHERE username = :name", name, Long.class);
    }

    /** Detaches the tags from the account's posts and recounts them. */
    void clearTags(long userId) {
        List<Long> tags = jdbc.queryForList("""
                SELECT id FROM tags WHERE id IN (
                  SELECT pt.tag_id FROM post_tags pt JOIN posts p ON p.id = pt.post_id WHERE p.user_id = :id)
                ORDER BY id FOR UPDATE
                """, id(userId), Long.class);
        if (tags.isEmpty()) {
            return;
        }
        jdbc.update("DELETE FROM post_tags WHERE post_id IN (SELECT id FROM posts WHERE user_id = :id)", id(userId));
        jdbc.update("""
                UPDATE tags SET post_count = (
                  SELECT count(*) FROM post_tags pt JOIN posts p ON p.id = pt.post_id
                  WHERE pt.tag_id = tags.id AND %s)
                WHERE id IN (:tags)
                """.formatted(PublicContent.post("p")), new MapSqlParameterSource("tags", tags));
    }

    /** Deletes the account's notifications and clears whatever other people's say about it or its posts. */
    void clearNotifications(long userId) {
        jdbc.update("DELETE FROM notifications WHERE recipient_id = :id", id(userId));
        jdbc.update("""
                UPDATE notifications SET message = NULL, sender_id = nullif(sender_id, :id)
                WHERE sender_id = :id
                   OR (entity_type = 'POST' AND entity_id IN (SELECT id FROM posts WHERE user_id = :id))
                   OR (entity_type = 'COMMENT' AND entity_id IN (
                         SELECT c.id FROM comments c JOIN posts p ON p.id = c.post_id
                         WHERE c.user_id = :id OR p.user_id = :id))
                """, id(userId));
    }

    /** Anonymizes events by or about the account; the rows stay, so counts do not change. */
    void clearEvents(long userId) {
        jdbc.update("""
                UPDATE activity_events SET ip_address = NULL, metadata = NULL, user_id = NULL,
                  entity_id = CASE WHEN entity_type = 'USER' THEN NULL ELSE entity_id END
                WHERE user_id = :id OR (entity_type = 'USER' AND entity_id = :id)
                """, id(userId));
    }

    /** Takes the account's votes back. */
    void removeVotes(long userId) {
        for (String table : List.of("posts", "comments")) {
            String target = "posts".equals(table) ? "post_id" : "comment_id";
            jdbc.update("""
                    UPDATE %1$s t SET vote_score = t.vote_score - CASE v.vote_type WHEN 'UP' THEN 1 ELSE -1 END
                    FROM votes v WHERE v.user_id = :id AND v.%2$s = t.id
                    """.formatted(table, target), id(userId));
        }
        jdbc.update("DELETE FROM votes WHERE user_id = :id", id(userId));
    }

    /** Empties the account's comments. They stay as placeholders that hold replies and old links together. */
    void clearComments(long userId, long placeholderId) {
        jdbc.update("""
                UPDATE posts p SET comment_count = p.comment_count - c.n
                FROM (SELECT post_id, count(*) AS n FROM comments
                      WHERE user_id = :id AND status = 'VISIBLE' GROUP BY post_id) c
                WHERE c.post_id = p.id
                """, id(userId));
        // A hidden comment also hides the replies below it, so it has to stay hidden.
        jdbc.update("""
                UPDATE comments SET user_id = :placeholder, content = '',
                  status = CASE status WHEN 'HIDDEN' THEN status ELSE 'DELETED' END
                WHERE user_id = :id
                """, id(userId).addValue("placeholder", placeholderId));
    }

    /**
     * Empties the account's posts. Public ones keep their status and so their
     * readable discussion. The others are deleted, or only closed when other
     * people wrote in them.
     */
    void clearPosts(long userId, long placeholderId) {
        var parameters = id(userId).addValue("placeholder", placeholderId);
        jdbc.update("""
                DELETE FROM posts p WHERE p.user_id = :id AND p.status NOT IN ('PUBLISHED', 'LOCKED')
                  AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.post_id = p.id AND c.user_id <> :placeholder)
                """, parameters);
        jdbc.update("""
                UPDATE posts SET user_id = :placeholder, title = '', content = '', category_id = NULL, is_pinned = false,
                  erased_slug_hash = encode(sha256(convert_to(slug, 'UTF8')), 'hex'),
                  slug = 'deleted-' || gen_random_uuid(),
                  status = CASE status WHEN 'DRAFT' THEN 'DELETED' ELSE status END
                WHERE user_id = :id
                """, parameters);
    }

    /** Deletes the account; what still belongs only to it goes with it through the foreign keys. */
    void deleteAccount(long userId) {
        jdbc.update("DELETE FROM users WHERE id = :id", id(userId));
    }

    private static MapSqlParameterSource id(long userId) {
        return new MapSqlParameterSource("id", userId);
    }
}
