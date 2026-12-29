package com.devpulse.account;

import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.Filter;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** Two members and their browsers, over real sessions, CSRF and the migrated schema. */
abstract class AccountApiTestBase {

    static final String PASSWORD = "Password123!";

    @Autowired private WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;

    final String run = UUID.randomUUID().toString().substring(0, 8);
    final String tag = "tag" + run;
    MockMvc mvc;
    Browser owner;
    Browser other;
    String ownerName;
    String otherName;

    /** One browser: its cookies and a fresh CSRF token for each unsafe request. */
    final class Browser {
        final Map<String, Cookie> cookies = new HashMap<>();

        MockHttpServletResponse read(String path) throws Exception {
            return perform(get(path));
        }

        MockHttpServletResponse write(MockHttpServletRequestBuilder request, String json) throws Exception {
            String body = perform(get("/auth/csrf")).getContentAsString();
            request.header(JsonPath.read(body, "$.headerName"), JsonPath.<String>read(body, "$.token"));
            if (json != null) {
                request.contentType("application/json").content(json);
            }
            return perform(request);
        }

        MockHttpServletResponse perform(MockHttpServletRequestBuilder request) throws Exception {
            if (!cookies.isEmpty()) {
                request.cookie(cookies.values().toArray(Cookie[]::new));
            }
            var response = mvc.perform(request).andReturn().getResponse();
            for (Cookie cookie : response.getCookies()) {
                if (cookie.getMaxAge() == 0) {
                    cookies.remove(cookie.getName());
                } else {
                    cookies.put(cookie.getName(), cookie);
                }
            }
            return response;
        }
    }

    @BeforeEach
    void setUp() throws Exception {
        mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(context.getBean("springSessionRepositoryFilter", Filter.class))
                .apply(springSecurity()).build();
        ownerName = "owner-" + run;
        otherName = "other-" + run;
        owner = register(ownerName);
        other = register(otherName);
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM posts WHERE user_id IN (SELECT id FROM users WHERE username LIKE ?)", "%-" + run);
        jdbc.update("DELETE FROM users WHERE username LIKE ?", "%-" + run);
        jdbc.update("DELETE FROM tags WHERE slug = ?", tag);
    }

    Browser register(String username) throws Exception {
        Browser browser = new Browser();
        assertThat(browser.write(post("/auth/register"), "{\"username\":\"" + username + "\",\"email\":\"" + username
                + "@example.test\",\"password\":\"" + PASSWORD + "\"}").getStatus()).isEqualTo(201);
        return browser;
    }

    MockHttpServletResponse login(Browser browser) throws Exception {
        return browser.write(post("/auth/login"), credentials(PASSWORD));
    }

    MockHttpServletResponse requestDeletion() throws Exception {
        var response = owner.write(post("/users/me/deletion"), password());
        assertThat(response.getStatus()).isEqualTo(200);
        return response;
    }

    static String password() {
        return "{\"currentPassword\":\"" + PASSWORD + "\"}";
    }

    String credentials(String password) {
        return "{\"username\":\"" + ownerName + "\",\"password\":\"" + password + "\"}";
    }

    String createPost(Browser author, String title, boolean draft) throws Exception {
        Long category = jdbc.queryForObject("SELECT min(id) FROM categories", Long.class);
        var response = author.write(post("/forum/posts"), "{\"title\":\"" + title + "\",\"content\":\"Content of "
                + title + " long enough\",\"categoryId\":" + category + ",\"tags\":[\"" + tag + "\"],\"draft\":" + draft + "}");
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        return JsonPath.read(response.getContentAsString(), "$.slug");
    }

    long comment(Browser author, String slug, String content, Long parent) throws Exception {
        var response = author.write(post("/forum/posts/" + slug + "/comments"),
                "{\"content\":\"" + content + "\",\"parentId\":" + parent + "}");
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        return JsonPath.<Integer>read(response.getContentAsString(), "$.id");
    }

    long postId(String slug) {
        return jdbc.queryForObject("SELECT id FROM posts WHERE slug = ?", Long.class, slug);
    }

    int tagCount() {
        return jdbc.queryForObject("SELECT post_count FROM tags WHERE slug = ?", Integer.class, tag);
    }
}
