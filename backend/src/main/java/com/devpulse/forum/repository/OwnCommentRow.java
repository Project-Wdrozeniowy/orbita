package com.devpulse.forum.repository;

import com.devpulse.forum.entity.PostStatus;

import java.time.OffsetDateTime;

/**
 * A user's comment with its post's title, slug, status and author, for the list of their own comments;
 * {@code postAuthorHidden} when the author's account is pending deletion.
 */
public record OwnCommentRow(Long id, String content, OffsetDateTime createdAt, OffsetDateTime updatedAt,
                            String postTitle, String postSlug, PostStatus postStatus, String postAuthor,
                            boolean postAuthorHidden) {
}
