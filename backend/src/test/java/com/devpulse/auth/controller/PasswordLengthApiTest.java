package com.devpulse.auth.controller;

import com.devpulse.support.MigratedSchemaTest;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.Filter;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Registration and password change accept the same passwords: up to 72 bytes in
 * UTF-8, the most BCrypt can hash. Runs over real sessions and the real encoder.
 */
@MigratedSchemaTest
@ExtendWith(OutputCaptureExtension.class)
class PasswordLengthApiTest {

    private static final String OLD_PASSWORD = "Password123!";
    private static final String BYTE_LIMIT = "must be at most 72 bytes in UTF-8";

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    private final String username = "length-" + UUID.randomUUID().toString().substring(0, 8);
    private final Map<String, Cookie> cookies = new HashMap<>();
    private MockMvc mvc;

    static Stream<Arguments> supported() {
        return Stream.of(
                arguments("72 ASCII characters", "a1" + "b".repeat(70)),
                arguments("37 characters, 72 bytes", "a1" + "ż".repeat(35)),
                arguments("72 bytes with emoji", "a1bc" + "😀".repeat(17)));
    }

    static Stream<Arguments> tooLong() {
        return Stream.of(
                arguments("73 ASCII characters", "a1" + "b".repeat(71)),
                arguments("38 characters, 74 bytes", "a1" + "ż".repeat(36)),
                arguments("73 bytes with emoji", "a1bcd" + "😀".repeat(17)),
                arguments("128 ASCII characters", "a1" + "b".repeat(126)),
                arguments("129 ASCII characters", "a1" + "b".repeat(127)));
    }

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(context.getBean("springSessionRepositoryFilter", Filter.class))
                .apply(springSecurity()).build();
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM users WHERE username = ?", username);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("supported")
    void registrationAcceptsAPasswordUpToTheLimit(String name, String password) throws Exception {
        assertThat(register(password).getStatus()).isEqualTo(201);

        cookies.clear();
        assertThat(login(password)).isEqualTo(204);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("tooLong")
    void registrationRejectsALongerPasswordAndCreatesNoAccount(String name, String password, CapturedOutput output)
            throws Exception {
        var response = register(password);

        assertRejected(response, "password", password, output);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users WHERE username = ?", Integer.class, username))
                .isZero();
        assertThat(perform(get("/users/me")).getStatus()).isEqualTo(401);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("supported")
    void passwordChangeAcceptsAPasswordUpToTheLimitAndEndsTheSession(String name, String password) throws Exception {
        register(OLD_PASSWORD);
        Cookie session = cookies.get("SESSION");

        assertThat(changePassword(password).getStatus()).isEqualTo(204);

        assertThat(mvc.perform(get("/users/me").cookie(session)).andReturn().getResponse().getStatus()).isEqualTo(401);
        cookies.clear();
        assertThat(login(OLD_PASSWORD)).isEqualTo(401);
        assertThat(login(password)).isEqualTo(204);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("tooLong")
    void passwordChangeRejectsALongerPasswordAndChangesNothing(String name, String password, CapturedOutput output)
            throws Exception {
        register(OLD_PASSWORD);
        Map<String, Object> before = credentialsRow();

        var response = changePassword(password);

        assertRejected(response, "newPassword", password, output);
        assertThat(credentialsRow()).isEqualTo(before);
        assertThat(perform(get("/users/me")).getStatus()).isEqualTo(200);
    }

    private void assertRejected(MockHttpServletResponse response, String field, String password, CapturedOutput output)
            throws Exception {
        String body = response.getContentAsString(StandardCharsets.UTF_8);
        assertThat(response.getStatus()).as(body).isEqualTo(400);
        assertThat(JsonPath.<Map<String, String>>read(body, "$.errors")).containsOnlyKeys(field);
        assertThat(JsonPath.<String>read(body, "$.errors." + field)).contains(BYTE_LIMIT);
        assertThat(body).doesNotContain(password);
        assertThat(output.getAll()).doesNotContain(password);
    }

    private Map<String, Object> credentialsRow() {
        return jdbc.queryForMap("SELECT password_hash, auth_version FROM users WHERE username = ?", username);
    }

    private MockHttpServletResponse register(String password) throws Exception {
        return write("/auth/register", "{\"username\":\"" + username + "\",\"email\":\"" + username
                + "@example.test\",\"password\":\"" + password + "\"}");
    }

    private int login(String password) throws Exception {
        return write("/auth/login", "{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}").getStatus();
    }

    private MockHttpServletResponse changePassword(String password) throws Exception {
        return write("/users/me/password",
                "{\"currentPassword\":\"" + OLD_PASSWORD + "\",\"newPassword\":\"" + password + "\"}");
    }

    private MockHttpServletResponse write(String path, String json) throws Exception {
        String csrf = perform(get("/auth/csrf")).getContentAsString();
        return perform(post(path).contentType("application/json").content(json)
                .header(JsonPath.read(csrf, "$.headerName"), JsonPath.<String>read(csrf, "$.token")));
    }

    private MockHttpServletResponse perform(MockHttpServletRequestBuilder request) throws Exception {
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
