package com.devpulse.user.controller;

import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.empty;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Author follows through the security filter chain and the migrated schema (PWDRZ-227). */
@MigratedSchemaTest
@Transactional
class AuthorFollowApiTest {

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private final String run = UUID.randomUUID().toString().substring(0, 8);
    private final String reader = "reader-" + run;
    private final String author = "author-" + run;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        account(reader);
        account(author);
    }

    @Test
    void followingAndUnfollowingAreIdempotent() throws Exception {
        expectFollowing(reader, author, false);

        follow(reader, author, 204);
        follow(reader, author, 204);
        assertThat(rows(author)).isOne();
        expectFollowing(reader, author, true);
        // A follow has a direction.
        expectFollowing(author, reader, false);

        unfollow(reader, author);
        unfollow(reader, author);
        assertThat(rows(author)).isZero();
        expectFollowing(reader, author, false);
        mvc.perform(get("/users/me/follows").with(as(reader))).andExpect(jsonPath("$.content", empty()));
    }

    @Test
    void selfAndUnavailableAuthorsAreRejected() throws Exception {
        follow(reader, reader, 400);
        expectFollowing(reader, reader, false);
        follow(reader, "missing-" + run, 404);
        for (String unavailable : new String[] {"BANNED", "DEACTIVATED"}) {
            setStatus(author, unavailable);
            follow(reader, author, 404);
            mvc.perform(get("/users/{name}/follow", author).with(as(reader))).andExpect(status().isNotFound());
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM author_follows f JOIN users u ON u.id = f.follower_id "
                + "WHERE u.username = ?", Long.class, reader)).isZero();
    }

    @Test
    void theListIsTheCallersOwnNewestFirstWithPublicFieldsOnly() throws Exception {
        String second = "second-" + run;
        account(second);
        followAt(reader, author, "2026-01-01T00:00:00Z");
        followAt(reader, second, "2026-01-02T00:00:00Z");
        followAt(author, reader, "2026-01-03T00:00:00Z");

        mvc.perform(get("/users/me/follows").with(as(reader)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[*].username", contains(second, author)))
                .andExpect(jsonPath("$.content[0].keys()",
                        containsInAnyOrder("id", "username", "displayName", "avatarUrl", "role")));
        mvc.perform(get("/users/me/follows?page=1&size=1").with(as(reader)))
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[*].username", contains(author)));
        mvc.perform(get("/users/me/follows").with(as(author)))
                .andExpect(jsonPath("$.content[*].username", contains(reader)));
        for (String invalid : new String[] {"page=-1", "size=0", "size=51"}) {
            mvc.perform(get("/users/me/follows?" + invalid).with(as(reader))).andExpect(status().isBadRequest());
        }
    }

    @Test
    void guestsAndRequestsWithoutCsrfAreRefused() throws Exception {
        mvc.perform(get("/users/me/follows")).andExpect(status().isUnauthorized());
        mvc.perform(get("/users/{name}/follow", author)).andExpect(status().isUnauthorized());
        mvc.perform(put("/users/{name}/follow", author).with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(delete("/users/{name}/follow", author).with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(put("/users/{name}/follow", author).with(as(reader))).andExpect(status().isForbidden());
        // Nobody else's list has an address.
        mvc.perform(get("/users/{name}/follows", author).with(as(reader))).andExpect(status().isNotFound());
        assertThat(rows(author)).isZero();
    }

    @Test
    void aDeactivatedAuthorIsHiddenAndComesBackWhileErasureRemovesTheRelations() throws Exception {
        follow(reader, author, 204);
        follow(author, reader, 204);

        setStatus(author, "DEACTIVATED");
        mvc.perform(get("/users/me/follows").with(as(reader)))
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.content", empty()));
        assertThat(rows(author)).as("the relation is kept while the author can come back").isOne();

        setStatus(author, "ACTIVE");
        expectFollowing(reader, author, true);
        mvc.perform(get("/users/me/follows").with(as(reader))).andExpect(jsonPath("$.totalElements").value(1));

        setStatus(author, "DEACTIVATED");
        unfollow(reader, author);
        assertThat(rows(author)).as("a hidden author can still be unfollowed").isZero();

        setStatus(author, "ACTIVE");
        follow(reader, author, 204);
        Long id = id(author);
        jdbc.update("DELETE FROM users WHERE id = ?", id);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM author_follows WHERE ? IN (follower_id, author_id)",
                Long.class, id)).isZero();
        assertThat(id(reader)).isNotNull();
    }

    @Test
    void takingPartInAThreadNeverFollowsItsAuthor() throws Exception {
        String slug = "thread-" + run;
        jdbc.update("INSERT INTO posts (user_id, title, slug, content) VALUES (?, 'Thread', ?, 'Body')",
                id(author), slug);
        mvc.perform(put("/forum/posts/{slug}/subscription", slug).with(as(reader)).with(csrf()))
                .andExpect(status().isNoContent());
        mvc.perform(post("/forum/posts/{slug}/comments", slug).with(as(reader)).with(csrf())
                .contentType("application/json").content("{\"content\":\"Hello\"}")).andExpect(status().isCreated());
        assertThat(rows(author)).isZero();
        mvc.perform(get("/users/me/follows").with(as(reader))).andExpect(jsonPath("$.totalElements").value(0));
    }

    private void follow(String caller, String username, int expected) throws Exception {
        mvc.perform(put("/users/{name}/follow", username).with(as(caller)).with(csrf()))
                .andExpect(status().is(expected));
    }

    private void unfollow(String caller, String username) throws Exception {
        mvc.perform(delete("/users/{name}/follow", username).with(as(caller)).with(csrf()))
                .andExpect(status().isNoContent());
    }

    private void expectFollowing(String caller, String username, boolean following) throws Exception {
        mvc.perform(get("/users/{name}/follow", username).with(as(caller)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.following").value(following));
    }

    private static RequestPostProcessor as(String username) {
        return user(username).roles("USER");
    }

    private void account(String username) {
        jdbc.update("INSERT INTO users (username, email, password_hash) VALUES (?, ?, 'hash')",
                username, username + "@example.test");
    }

    private void setStatus(String username, String status) {
        jdbc.update("UPDATE users SET status = CAST(? AS user_status) WHERE username = ?", status, username);
        // The test transaction would otherwise keep reading the account it loaded before.
        entityManager.clear();
    }

    @jakarta.persistence.PersistenceContext private jakarta.persistence.EntityManager entityManager;

    private void followAt(String follower, String followed, String at) {
        jdbc.update("INSERT INTO author_follows (follower_id, author_id, created_at) VALUES (?, ?, CAST(? AS timestamptz))",
                id(follower), id(followed), at);
    }

    private Long id(String username) {
        return jdbc.queryForObject("SELECT id FROM users WHERE username = ?", Long.class, username);
    }

    private long rows(String username) {
        return jdbc.queryForObject("SELECT count(*) FROM author_follows WHERE author_id = ?", Long.class, id(username));
    }
}
