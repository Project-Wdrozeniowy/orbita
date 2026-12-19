package com.devpulse.account;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Deletion request and cancellation over real sessions, CSRF and the migrated schema (PWDRZ-222). */
@MigratedSchemaTest
class AccountDeletionApiTest extends AccountApiTestBase {

    @Test
    void aVerifiedRequestStoresTheDeadlineAndEndsEverySession() throws Exception {
        Browser secondDevice = new Browser();
        assertThat(login(secondDevice).getStatus()).isEqualTo(204);

        assertThat(owner.write(post("/users/me/deletion"), "{\"currentPassword\":\"Wrong123!\"}").getStatus())
                .isEqualTo(400);
        assertThat(owner.write(post("/users/me/deletion"), "{}").getStatus()).isEqualTo(400);
        assertThat(owner.read("/users/me").getStatus()).isEqualTo(200);
        assertThat(deadline()).isNull();

        Cookie oldSession = owner.cookies.get("SESSION");
        var requested = requestDeletion();
        OffsetDateTime answered = OffsetDateTime.parse(JsonPath.read(requested.getContentAsString(), "$.deletionDeadline"));
        assertThat(answered.toInstant()).isCloseTo(Instant.now().plus(Duration.ofDays(14)), within(Duration.ofMinutes(1)));
        assertThat(deadline().toInstant()).isEqualTo(answered.toInstant());

        assertThat(mvc.perform(get("/users/me").cookie(oldSession)).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(secondDevice.read("/users/me").getStatus()).isEqualTo(401);
    }

    @Test
    void theRequestNeedsASessionAndCsrf() throws Exception {
        assertThat(new Browser().write(post("/users/me/deletion"), password()).getStatus()).isEqualTo(401);
        assertThat(owner.perform(post("/users/me/deletion").contentType("application/json").content(password()))
                .getStatus()).isEqualTo(403);
        assertThat(mvc.perform(post("/auth/deletion-cancellation").contentType("application/json")
                .content(credentials(PASSWORD))).andReturn().getResponse().getStatus()).isEqualTo(403);
        assertThat(deadline()).isNull();
    }

    @Test
    void signingInNeitherWorksNorCancels() throws Exception {
        requestDeletion();
        OffsetDateTime before = deadline();
        assertThat(login(new Browser()).getStatus()).isEqualTo(401);
        assertThat(deadline()).isEqualTo(before);
    }

    @Test
    void cancellationNeedsCredentialsAndDoesNotReviveOldSessions() throws Exception {
        Browser secondDevice = new Browser();
        login(secondDevice);
        Browser guest = new Browser();
        assertThat(cancel(guest, PASSWORD).getStatus()).isEqualTo(409);
        requestDeletion();

        assertThat(cancel(guest, "Wrong123!").getStatus()).isEqualTo(401);
        assertThat(deadline()).isNotNull();
        assertThat(cancel(guest, PASSWORD).getStatus()).isEqualTo(204);
        assertThat(deadline()).isNull();

        assertThat(guest.read("/users/me").getStatus()).as("cancelling does not sign in").isEqualTo(401);
        assertThat(secondDevice.read("/users/me").getStatus()).as("a revoked session stays revoked").isEqualTo(401);
        assertThat(login(guest).getStatus()).isEqualTo(204);
        assertThat(guest.read("/users/me").getStatus()).isEqualTo(200);
    }

    @Test
    void cancellationIsGoneAfterTheDeadlineAndABannedAccountCannotCancel() throws Exception {
        requestDeletion();
        jdbc.update("UPDATE users SET status = 'BANNED' WHERE username = ?", ownerName);
        assertThat(cancel(new Browser(), PASSWORD).getStatus()).isEqualTo(401);
        jdbc.update("UPDATE users SET status = 'DEACTIVATED', deletion_deadline = now() - interval '1 second' "
                + "WHERE username = ?", ownerName);
        assertThat(cancel(new Browser(), "Wrong123!").getStatus()).isEqualTo(401);
        assertThat(cancel(new Browser(), PASSWORD).getStatus()).isEqualTo(410);
        assertThat(deadline()).isNotNull();
        assertThat(new Browser().read("/users/" + ownerName).getStatus()).isEqualTo(404);
    }

    @Test
    void contentIsHiddenRepliesStayAndCancellationRestoresEverything() throws Exception {
        String ownPost = createPost(owner, "Owned " + run, false);
        String ownDraft = createPost(owner, "Draft " + run, true);
        String othersPost = createPost(other, "Foreign " + run, false);
        long reply = comment(other, ownPost, "reply by other " + run, null);
        comment(owner, ownPost, "owner answers " + run, reply);
        long thirdReply = comment(register("third-" + run), ownPost, "third answers " + run, reply);
        long ownerComment = comment(owner, othersPost, "words by owner " + run, null);
        long below = comment(other, othersPost, "answer below " + run, ownerComment);
        assertThat(owner.write(put("/users/me/analytics-visibility"), "{\"enabled\":true}").getStatus()).isEqualTo(200);
        long ownPostId = postId(ownPost);

        List<String> public_ = List.of("/users/" + ownerName, "/analytics/public/profiles/" + ownerName + "/summary",
                "/forum/posts/" + ownPost, "/forum/posts/" + ownPost + "/comments",
                "/forum/posts/" + othersPost + "/comments", "/analytics/public/posts/" + ownPostId,
                "/forum/posts?author=" + ownerName, "/search?q=" + run, "/forum/tags?limit=100",
                "/analytics/public/posts/" + postId(othersPost));
        Map<String, Object> before = new HashMap<>();
        for (String path : public_) {
            before.put(path, comparable(path));
        }
        assertThat(tagCount()).isEqualTo(2);

        requestDeletion();
        Browser guest = new Browser();

        assertThat(guest.read("/users/" + ownerName).getStatus()).isEqualTo(404);
        assertThat(guest.read("/analytics/public/profiles/" + ownerName + "/summary").getStatus()).isEqualTo(404);
        assertThat(guest.read("/analytics/public/posts/" + ownPostId).getStatus()).isEqualTo(404);

        var gone = guest.read("/forum/posts/" + ownPost);
        assertThat(gone.getStatus()).isEqualTo(410);
        assertThat(gone.getContentAsString()).doesNotContain(ownerName, "Owned");
        assertThat(guest.read("/forum/posts/" + ownDraft).getStatus()).isEqualTo(404);

        String replies = guest.read("/forum/posts/" + ownPost + "/comments").getContentAsString();
        assertThat(replies).contains("reply by other " + run, otherName).doesNotContain(ownerName);
        String thread = guest.read("/forum/posts/" + othersPost + "/comments").getContentAsString();
        assertThat(thread).contains("answer below " + run).doesNotContain("words by owner", ownerName);
        assertThat(JsonPath.<String>read(thread, "$.content[0].status")).isEqualTo("DELETED");
        assertThat(JsonPath.<Integer>read(thread, "$.content[0].replies[0].id")).isEqualTo((int) below);

        for (String path : List.of("/forum/posts?size=50", "/forum/posts?author=" + ownerName, "/search?q=" + run,
                "/analytics/trending-posts?period=7d", "/recommendations/posts?limit=100")) {
            var listing = guest.read(path);
            assertThat(listing.getStatus()).as(path).isEqualTo(200);
            assertThat(listing.getContentAsString()).as(path).doesNotContain(ownerName, "Owned " + run, ownPost);
        }
        assertThat(tagCount()).isEqualTo(1);
        assertThat(JsonPath.<Integer>read(guest.read("/analytics/public/posts/" + postId(othersPost))
                .getContentAsString(), "$.commentCount")).isEqualTo(1);

        assertOtherMemberSeesNothingOfTheOwner(ownPost, thirdReply, ownerComment);

        assertThat(cancel(guest, PASSWORD).getStatus()).isEqualTo(204);
        for (String path : public_) {
            assertThat(comparable(path)).as(path).isEqualTo(before.get(path));
        }
        assertThat(tagCount()).isEqualTo(2);
        login(owner);
        assertThat(owner.read("/forum/posts/" + ownDraft).getStatus()).isEqualTo(200);
    }

    private void assertOtherMemberSeesNothingOfTheOwner(String ownPost, long thirdReply, long ownerComment)
            throws Exception {
        String notifications = other.read("/notifications").getContentAsString();
        assertThat(JsonPath.<Integer>read(notifications, "$.totalElements")).isEqualTo(2);
        // The slug stays: it is the address of the discussion that others can still read.
        assertThat(notifications).doesNotContain(ownerName, "Owned");
        assertThat(JsonPath.<String>read(notifications, "$.content[0].senderUsername")).isEqualTo("third-" + run);
        assertThat(JsonPath.<Integer>read(notifications, "$.content[0].destination.commentId"))
                .isEqualTo((int) thirdReply);
        assertThat(JsonPath.<Object>read(notifications, "$.content[1].destination.commentId")).isNull();
        assertThat(JsonPath.<String>read(notifications, "$.content[1].destination.postSlug"))
                .as("a comment by the owner leads to its discussion").isEqualTo(ownPost);
        String comments = other.read("/users/me/comments").getContentAsString();
        assertThat(comments).contains("reply by other " + run, ownPost).doesNotContain("Owned " + run);
        assertThat(other.read("/users/me/subscriptions").getContentAsString()).doesNotContain(ownerName, ownPost);

        // The thread is closed to new activity, but people keep control of what they wrote.
        assertThat(other.write(post("/forum/posts/" + ownPost + "/comments"), "{\"content\":\"late\"}").getStatus())
                .isEqualTo(410);
        assertThat(other.write(post("/forum/votes"), "{\"entityType\":\"COMMENT\",\"entityId\":" + ownerComment
                + ",\"voteType\":\"UP\"}").getStatus()).isEqualTo(404);
        assertThat(other.write(post("/forum/votes"), "{\"entityType\":\"POST\",\"entityId\":" + postId(ownPost)
                + ",\"voteType\":\"UP\"}").getStatus()).isEqualTo(410);
        assertThat(other.write(post("/forum/posts/" + slugOfComment(ownerComment) + "/comments"),
                "{\"content\":\"late\",\"parentId\":" + ownerComment + "}").getStatus()).isEqualTo(409);

        // Staff cannot reach the hidden content either.
        jdbc.update("UPDATE users SET role = 'ADMIN' WHERE username = ?", otherName);
        assertThat(other.write(delete("/forum/posts/" + ownPost), null).getStatus()).isEqualTo(410);
        assertThat(other.write(delete("/forum/comments/" + ownerComment), null).getStatus()).isEqualTo(404);
        assertThat(other.read("/analytics/posts/" + postId(ownPost)).getStatus()).isEqualTo(404);
        assertThat(other.read("/forum/posts?status=DRAFT&size=50").getContentAsString()).doesNotContain(ownerName);
        jdbc.update("UPDATE users SET role = 'USER' WHERE username = ?", otherName);
    }

    @Test
    void ownCommentsInAHiddenThreadCanStillBeDeleted() throws Exception {
        String ownPost = createPost(owner, "Owned " + run, false);
        long reply = comment(other, ownPost, "reply", null);
        requestDeletion();
        assertThat(other.write(delete("/forum/comments/" + reply), null).getStatus()).isEqualTo(204);
    }

    /** The status and body without the fields that change with every request. */
    private Object comparable(String path) throws Exception {
        var response = new Browser().read(path);
        return response.getStatus() + " " + response.getContentAsString()
                .replaceAll("\"(generatedAt|windowEnd|windowStart)\":\"[^\"]*\"", "");
    }

    private MockHttpServletResponse cancel(Browser browser, String password) throws Exception {
        return browser.write(post("/auth/deletion-cancellation"), credentials(password));
    }

    private String slugOfComment(long id) {
        return jdbc.queryForObject("SELECT p.slug FROM posts p JOIN comments c ON c.post_id = p.id WHERE c.id = ?",
                String.class, id);
    }

    private OffsetDateTime deadline() {
        return jdbc.queryForObject("SELECT deletion_deadline FROM users WHERE username = ?",
                OffsetDateTime.class, ownerName);
    }
}
