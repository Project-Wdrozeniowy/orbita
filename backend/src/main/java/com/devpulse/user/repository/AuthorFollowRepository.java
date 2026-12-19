package com.devpulse.user.repository;

import com.devpulse.auth.entity.User;
import com.devpulse.auth.entity.UserStatus;
import com.devpulse.user.entity.AuthorFollow;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Who follows whom. Each write is a single statement on the follower/author key. */
public interface AuthorFollowRepository extends JpaRepository<AuthorFollow, AuthorFollow.Key> {

    boolean existsByFollowerIdAndAuthorId(Long followerId, Long authorId);

    @Modifying
    @Query(value = "INSERT INTO author_follows (follower_id, author_id) VALUES (:followerId, :authorId) "
            + "ON CONFLICT DO NOTHING", nativeQuery = true)
    int follow(@Param("followerId") Long followerId, @Param("authorId") Long authorId);

    @Modifying
    @Query(value = "DELETE FROM author_follows WHERE follower_id = :followerId "
            + "AND author_id = (SELECT id FROM users WHERE username = :username)", nativeQuery = true)
    int unfollow(@Param("followerId") Long followerId, @Param("username") String username);

    /** The authors with {@code status} the user follows, most recently followed first. */
    @Query(value = "SELECT a FROM AuthorFollow f JOIN f.author a WHERE f.followerId = :followerId "
            + "AND a.status = :status ORDER BY f.createdAt DESC, f.authorId DESC",
            countQuery = "SELECT count(f) FROM AuthorFollow f JOIN f.author a WHERE f.followerId = :followerId "
                    + "AND a.status = :status")
    Page<User> findAuthorsFollowedBy(@Param("followerId") Long followerId, @Param("status") UserStatus status,
                                     Pageable pageable);
}
