package com.devpulse.user.entity;

import com.devpulse.auth.entity.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.io.Serializable;
import java.time.OffsetDateTime;

/**
 * A member following an author.
 *
 * <p>Maps to the {@code author_follows} table of migration V15. Rows are
 * written only through the native statements in
 * {@link com.devpulse.user.repository.AuthorFollowRepository}, which let
 * PostgreSQL settle concurrent requests; this entity is read-only.
 */
@Entity
@Table(name = "author_follows")
@IdClass(AuthorFollow.Key.class)
@Getter
@NoArgsConstructor
public class AuthorFollow {

    @Id
    @Column(name = "follower_id", insertable = false, updatable = false)
    private Long followerId;

    @Id
    @Column(name = "author_id", insertable = false, updatable = false)
    private Long authorId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_id", insertable = false, updatable = false)
    private User author;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private OffsetDateTime createdAt;

    /** Composite primary key of {@link AuthorFollow}. */
    @NoArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long followerId;
        private Long authorId;
    }
}
