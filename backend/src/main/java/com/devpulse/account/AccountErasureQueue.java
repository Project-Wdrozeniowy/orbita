package com.devpulse.account;

import com.devpulse.common.util.PublicContent;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;

@Repository
@RequiredArgsConstructor
class AccountErasureQueue {

    private static final String DUE = " WHERE deletion_deadline <= :cutoff AND username <> :placeholder";
    private final NamedParameterJdbcTemplate jdbc;

    record Candidate(long id, OffsetDateTime deadline) {}

    record Backlog(long due, long oldestAgeSeconds) {}

    List<Candidate> page(OffsetDateTime cutoff, Candidate after, int limit) {
        var parameters = dueAt(cutoff).addValue("limit", limit);
        String cursor = "";
        if (after != null) {
            cursor = " AND (deletion_deadline, id) > (:deadline, :id)";
            parameters.addValue("deadline", after.deadline()).addValue("id", after.id());
        }
        return jdbc.query("SELECT id, deletion_deadline FROM users" + DUE + cursor
                        + " ORDER BY deletion_deadline, id LIMIT :limit", parameters,
                (rs, row) -> new Candidate(rs.getLong("id"), rs.getObject("deletion_deadline", OffsetDateTime.class)));
    }

    Backlog backlog(OffsetDateTime now) {
        return jdbc.queryForObject("SELECT count(*) AS due, min(deletion_deadline) AS oldest FROM users" + DUE,
                dueAt(now), (rs, row) -> {
                    var oldest = rs.getObject("oldest", OffsetDateTime.class);
                    long age = oldest == null ? 0 : Duration.between(oldest, now).toSeconds();
                    return new Backlog(rs.getLong("due"), age);
                });
    }

    private static MapSqlParameterSource dueAt(OffsetDateTime cutoff) {
        return new MapSqlParameterSource("cutoff", cutoff).addValue("placeholder", PublicContent.ERASED_ACCOUNT);
    }
}
