package com.devpulse.account;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Permanent erasure over real sessions and the migrated schema (PWDRZ-223). */
@MigratedSchemaTest
class AccountErasureTest extends AccountApiTestBase {

    @Autowired private AccountErasureService erasure;

    @AfterEach
    void removeErasedContent() {
        jdbc.execute("DROP TRIGGER IF EXISTS interrupt_erasure ON users");
        jdbc.execute("DROP FUNCTION IF EXISTS interrupt_erasure()");
        jdbc.update("DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE username = '-' OR username LIKE ?)",
                "%-" + run);
        jdbc.update("DELETE FROM users WHERE username = '-'");
    }

    @Test
    void aPublicThreadStaysReachableThroughItsOldLinkWithoutTheAccount() throws Exception {
        String slug = createPost(owner, "Owned " + run, false);
        long reply = comment(other, slug, "reply by other " + run, null);
        long answer = comment(owner, slug, "owner answers " + run, reply);
        long below = comment(other, slug, "other again " + run, answer);
        long id = postId(slug);
        requestDeletion();

        assertThat(erasure.erase(userId(ownerName))).isTrue();

        Browser guest = new Browser();
        String neutral = jdbc.queryForObject("SELECT slug FROM posts WHERE id = ?", String.class, id);
        assertThat(neutral).startsWith("deleted-").doesNotContain("owned", run);
        for (String address : List.of(slug, neutral)) {
            var gone = guest.read("/forum/posts/" + address);
            assertThat(gone.getStatus()).as(address).isEqualTo(410);
            assertThat(gone.getContentAsString()).doesNotContain(ownerName, "Owned");
            var thread = guest.read("/forum/posts/" + address + "/comments");
            assertThat(thread.getStatus()).isEqualTo(200);
            String body = thread.getContentAsString();
            assertThat(body).contains("reply by other " + run, "other again " + run, otherName)
                    .doesNotContain(ownerName, "owner answers", "\"-\"");
            assertThat(JsonPath.<Integer>read(body, "$.content[0].replies[0].id")).isEqualTo((int) answer);
            assertThat(JsonPath.<String>read(body, "$.content[0].replies[0].status")).isEqualTo("DELETED");
            assertThat(JsonPath.<Object>read(body, "$.content[0].replies[0].content")).isNull();
            assertThat(JsonPath.<Object>read(body, "$.content[0].replies[0].author")).isNull();
            assertThat(JsonPath.<Integer>read(body, "$.content[0].replies[0].replies[0].id")).isEqualTo((int) below);
        }

        for (String path : List.of("/forum/posts?size=50", "/forum/posts?author=" + ownerName, "/forum/posts?author=-",
                "/search?q=" + run, "/search?q=deleted", "/analytics/trending-posts?period=7d",
                "/recommendations/posts?limit=100")) {
            var listing = guest.read(path);
            assertThat(listing.getStatus()).as(path).isEqualTo(200);
            assertThat(listing.getContentAsString()).as(path).doesNotContain(ownerName, "Owned " + run, slug, neutral);
        }
        assertThat(guest.read("/analytics/public/posts/" + id).getStatus()).isEqualTo(404);
        assertThat(guest.read("/users/" + ownerName).getStatus()).isEqualTo(404);
        assertThat(guest.read("/users/-").getStatus()).isEqualTo(404);
        assertThat(guest.read("/analytics/public/profiles/" + ownerName + "/summary").getStatus()).isEqualTo(404);

        // A new post with the old title must not take over the old link.
        assertThat(createPost(other, "Owned " + run, false)).isNotEqualTo(slug);
        assertThat(guest.read("/forum/posts/" + slug).getStatus()).isEqualTo(410);
    }

    @Test
    void contentThatWasNotPublicStaysClosed() throws Exception {
        String draft = createPost(owner, "Draft " + run, true);
        String withdrawn = createPost(owner, "Withdrawn " + run, false);
        long words = comment(other, withdrawn, "words in a withdrawn thread " + run, null);
        assertThat(owner.write(patch("/forum/posts/" + withdrawn), "{\"status\":\"DRAFT\"}").getStatus()).isEqualTo(200);
        String removed = createPost(owner, "Removed " + run, false);
        assertThat(owner.write(delete("/forum/posts/" + removed), null).getStatus()).isEqualTo(204);
        String foreign = createPost(other, "Foreign " + run, false);
        long hidden = comment(owner, foreign, "hidden words " + run, null);
        comment(other, foreign, "below the hidden one " + run, hidden);
        jdbc.update("UPDATE comments SET status = 'HIDDEN' WHERE id = ?", hidden);
        long withdrawnId = postId(withdrawn);

        erasure.erase(userId(ownerName));

        jdbc.update("UPDATE users SET role = 'ADMIN' WHERE username = ?", otherName);
        String neutral = jdbc.queryForObject("SELECT slug FROM posts WHERE id = ?", String.class, withdrawnId);
        for (Browser reader : List.of(new Browser(), other)) {
            for (String slug : List.of(draft, withdrawn, removed, neutral)) {
                assertThat(reader.read("/forum/posts/" + slug).getStatus()).as(slug).isEqualTo(404);
                assertThat(reader.read("/forum/posts/" + slug + "/comments").getStatus()).as(slug).isEqualTo(404);
            }
            assertThat(reader.read("/forum/posts/" + foreign + "/comments").getContentAsString())
                    .doesNotContain("hidden");
        }
        assertThat(count("posts WHERE slug IN (?, ?)", draft, removed)).as("nothing to preserve").isZero();
        assertThat(jdbc.queryForMap("SELECT title, content, status::text AS status FROM posts WHERE id = ?", withdrawnId))
                .isEqualTo(Map.of("title", "", "content", "", "status", "DELETED"));
        assertThat(jdbc.queryForObject("SELECT content FROM comments WHERE id = ?", String.class, words))
                .as("someone else's words are theirs").isEqualTo("words in a withdrawn thread " + run);
        assertThat(jdbc.queryForMap("SELECT content, status::text AS status FROM comments WHERE id = ?", hidden))
                .isEqualTo(Map.of("content", "", "status", "HIDDEN"));
    }

    @Test
    void personalAssociationsGoAndOtherPeoplesDataStays() throws Exception {
        long id = userId(ownerName);
        String ownPost = createPost(owner, "Owned " + run, false);
        String foreign = createPost(other, "Foreign " + run, false);
        Browser third = register("third-" + run);
        comment(third, ownPost, "third on owned " + run, null);
        long ownerComment = comment(owner, foreign, "owner on foreign " + run, null);
        long thirdComment = comment(third, foreign, "third on foreign " + run, ownerComment);
        vote(owner, "POST", postId(foreign));
        vote(third, "POST", postId(foreign));
        vote(owner, "COMMENT", thirdComment);
        vote(third, "POST", postId(ownPost));
        assertThat(owner.write(post("/forum/posts/" + foreign + "/openings"), opening()).getStatus()).isEqualTo(204);
        jdbc.update("INSERT INTO activity_events (user_id, event_type, entity_type, entity_id, metadata, ip_address) "
                + "VALUES (?, 'USER_REGISTERED', 'USER', ?, '{\"user_id\": 1}', '10.0.0.1')", id, id);
        long foreignId = postId(foreign);
        long ownId = postId(ownPost);
        Map<String, Object> unrelated = jdbc.queryForMap("SELECT title, content, slug, view_count FROM posts WHERE id = ?",
                foreignId);
        assertThat(tagCount()).isEqualTo(2);

        assertThat(erasure.erase(id)).isTrue();

        assertThat(count("users WHERE id = ? OR username = ? OR email LIKE ?", id, ownerName, ownerName + "%")).isZero();
        assertThat(count("votes WHERE user_id = ?", id)).isZero();
        assertThat(count("post_subscriptions WHERE user_id = ?", id)).isZero();
        assertThat(count("notifications WHERE recipient_id = ? OR sender_id = ?", id, id)).isZero();
        assertThat(count("notifications WHERE message LIKE ? OR message LIKE ?", "%" + ownerName + "%",
                "%Owned " + run + "%")).isZero();
        assertThat(count("activity_events WHERE user_id = ? OR (entity_type = 'USER' AND entity_id = ?)", id, id)).isZero();
        assertThat(count("activity_events WHERE event_type = 'USER_REGISTERED' AND user_id IS NULL "
                + "AND (metadata IS NOT NULL OR ip_address IS NOT NULL)")).isZero();
        assertThat(count("spring_session_attributes WHERE position(convert_to(?, 'UTF8') IN attribute_bytes) > 0",
                ownerName)).as("sessions").isZero();
        assertThat(count("post_tags WHERE post_id = ?", ownId)).isZero();
        assertThat(tagCount()).isEqualTo(1);

        assertThat(jdbc.queryForMap("SELECT title, content, slug, view_count FROM posts WHERE id = ?", foreignId))
                .isEqualTo(unrelated);
        assertThat(jdbc.queryForMap("SELECT vote_score, comment_count FROM posts WHERE id = ?", foreignId))
                .isEqualTo(Map.of("vote_score", 1, "comment_count", 1));
        assertThat(jdbc.queryForObject("SELECT vote_score FROM comments WHERE id = ?", Integer.class, thirdComment)).isZero();
        assertThat(count("activity_events WHERE entity_type = 'POST' AND entity_id = ?", foreignId)).isOne();
        assertThat(third.read("/users/me").getStatus()).isEqualTo(200);
        assertThat(owner.read("/users/me").getStatus()).isEqualTo(401);
    }

    @Test
    void oldDestinationsLeadToTheDiscussion() throws Exception {
        String foreign = createPost(other, "Foreign " + run, false);
        comment(owner, foreign, "owner on foreign " + run, comment(other, foreign, "other starts " + run, null));
        String ownPost = createPost(owner, "Owned " + run, false);
        long own = comment(other, ownPost, "other on owned " + run, null);

        erasure.erase(userId(ownerName));

        String notifications = other.read("/notifications").getContentAsString();
        assertThat(notifications).doesNotContain(ownerName, "Owned");
        assertThat(JsonPath.<Object>read(notifications, "$.content[0].senderUsername")).isNull();
        assertThat(JsonPath.<Object>read(notifications, "$.content[0].message")).isNull();
        assertThat(JsonPath.<Boolean>read(notifications, "$.content[0].destination.available")).isTrue();
        assertThat(JsonPath.<String>read(notifications, "$.content[0].destination.postSlug")).isEqualTo(foreign);
        assertThat(JsonPath.<Object>read(notifications, "$.content[0].destination.commentId")).isNull();

        String comments = other.read("/users/me/comments").getContentAsString();
        assertThat(comments).doesNotContain("Owned", ownPost);
        assertThat(JsonPath.<Integer>read(comments, "$.content[0].destination.commentId")).isEqualTo((int) own);
        String neutral = JsonPath.read(comments, "$.content[0].destination.postSlug");
        assertThat(other.read("/forum/posts/" + neutral + "/comments").getStatus()).isEqualTo(200);
    }

    @Test
    void anInterruptedErasureChangesNothingAndCanBeRepeated() throws Exception {
        long id = userId(ownerName);
        String slug = createPost(owner, "Owned " + run, false);
        comment(other, slug, "reply " + run, null);
        comment(owner, createPost(other, "Foreign " + run, false), "owner on foreign " + run, null);
        requestDeletion();
        String before = snapshot();
        jdbc.execute("CREATE FUNCTION interrupt_erasure() RETURNS trigger LANGUAGE plpgsql AS "
                + "$$ BEGIN RAISE EXCEPTION 'interrupted'; END $$");
        // Deleting the account is the last step, so everything else has already run by then.
        jdbc.execute("CREATE TRIGGER interrupt_erasure BEFORE DELETE ON users FOR EACH ROW "
                + "WHEN (OLD.id = " + id + ") EXECUTE FUNCTION interrupt_erasure()");

        assertThatThrownBy(() -> erasure.erase(id)).isInstanceOf(DataAccessException.class);
        assertThat(snapshot()).isEqualTo(before);

        jdbc.execute("DROP TRIGGER interrupt_erasure ON users");
        assertThat(erasure.erase(id)).isTrue();
        assertThat(new Browser().read("/forum/posts/" + slug).getStatus()).isEqualTo(410);
        String erased = snapshot();
        assertThat(erased).isNotEqualTo(before);

        assertThat(erasure.erase(id)).as("repeating it finds nothing to do").isFalse();
        assertThat(snapshot()).isEqualTo(erased);
    }

    @Test
    void thePlaceholderIsNotAnAccount() throws Exception {
        long before = count("users");
        erasure.erase(userId(ownerName));
        erasure.erase(userId(otherName));
        long placeholder = userId("-");
        assertThatIllegalArgumentException().isThrownBy(() -> erasure.erase(placeholder));
        assertThat(count("users")).as("one placeholder for both").isEqualTo(before - 1);
        assertThat(new Browser().write(post("/auth/login"), "{\"username\":\"-\",\"password\":\"!\"}").getStatus())
                .isEqualTo(401);
        assertThat(new Browser().write(post("/auth/deletion-cancellation"), "{\"username\":\"-\",\"password\":\"!\"}")
                .getStatus()).isEqualTo(401);

        Browser admin = register("admin-" + run);
        jdbc.update("UPDATE users SET role = 'ADMIN' WHERE username = ?", "admin-" + run);
        assertThat(JsonPath.<Integer>read(admin.read("/analytics/summary").getContentAsString(), "$.totalUsers"))
                .isEqualTo((int) count("users") - 1);
    }

    /** Everything stored about the accounts of this test and their content. */
    private String snapshot() {
        return String.join("\n", List.of(
                rows("SELECT u.* FROM users u WHERE username = '-' OR username LIKE '%-" + run + "' ORDER BY id"),
                rows("SELECT p.* FROM posts p ORDER BY id"), rows("SELECT c.* FROM comments c ORDER BY id"),
                rows("SELECT n.* FROM notifications n ORDER BY id"), rows("SELECT t.* FROM post_tags t ORDER BY 1, 2"),
                rows("SELECT s.* FROM post_subscriptions s ORDER BY 1, 2"), rows("SELECT * FROM tags ORDER BY id")));
    }

    private String rows(String query) {
        return jdbc.queryForObject("SELECT coalesce(string_agg(r::text, E'\\n'), '') FROM (" + query + ") r", String.class);
    }

    private void vote(Browser voter, String type, long id) throws Exception {
        assertThat(voter.write(post("/forum/votes"), "{\"entityType\":\"" + type + "\",\"entityId\":" + id
                + ",\"voteType\":\"UP\"}").getStatus()).isIn(200, 201);
    }

    private static String opening() {
        return "{\"openingId\":\"" + UUID.randomUUID() + "\"}";
    }

    private long userId(String username) {
        return jdbc.queryForObject("SELECT id FROM users WHERE username = ?", Long.class, username);
    }

    private long count(String tableAndCondition, Object... args) {
        return jdbc.queryForObject("SELECT count(*) FROM " + tableAndCondition, Long.class, args);
    }
}
