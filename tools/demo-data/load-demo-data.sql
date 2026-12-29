-- Synthetic analytics exploration dataset for an owned demo database (PWDRZ-187).
--
-- Every account, post, comment, vote and opening below is invented. Accounts
-- use the reserved domain demo.orbita.invalid and are named "(synthetic)";
-- posts start with "[Demo]". Never load this into a database with real users.
--
-- Invoked by the local demo CLI. See tools/demo-data/README.md.
--
-- The target must be an owned, migrated *_demo database named in "confirm".
-- "seed" only loads a vacant demo. "replace" explicitly replaces its content
-- and invalidates its sessions. "inspect" only checks and reports the state.
--
-- History covers the 69 UTC days before the anchor day (default: today in
-- UTC). The anchor day itself stays empty, so the figures do not depend on the
-- time of loading. Everything runs in one transaction.

\set ON_ERROR_STOP on

\if :{?confirm}
\else
\echo 'Refusing: pass -v confirm=<database name> to load the synthetic demo dataset.'
SELECT 1 / 0 AS confirm_is_required;
\endif

\if :{?anchor}
\else
\set anchor ''
\endif
\if :{?mode}
\else
\set mode 'inspect'
\endif

BEGIN;
SET LOCAL search_path = public, pg_temp;
SET LOCAL lock_timeout = '10s';

CREATE TEMP TABLE demo_settings ON COMMIT DROP AS
SELECT :'confirm'::text AS confirm,
       :'mode'::text AS mode,
       coalesce(nullif(:'anchor', '')::date, (now() AT TIME ZONE 'UTC')::date) AS anchor;

DO $$
DECLARE
    settings     demo_settings;
    marker record;
BEGIN
    SELECT * INTO settings FROM demo_settings;
    IF current_database() !~ '_demo$' THEN
        RAISE EXCEPTION 'Refusing: database % is not a demo database (its name must end with _demo)', current_database();
    END IF;
    IF settings.confirm IS DISTINCT FROM current_database() THEN
        RAISE EXCEPTION 'Refusing: confirm=% does not name the target database %', settings.confirm, current_database();
    END IF;
    IF to_regclass('flyway_schema_history') IS NULL THEN
        RAISE EXCEPTION 'Refusing: % has no Flyway history; start the backend on it once first', current_database();
    END IF;
    IF NOT EXISTS (SELECT 1 FROM flyway_schema_history WHERE version = '15' AND success) THEN
        RAISE EXCEPTION 'Refusing: % needs the Flyway migrations through V15', current_database();
    END IF;
    IF to_regclass('orbita_demo_control.dataset') IS NULL THEN
        RAISE EXCEPTION 'Refusing: % was not provisioned as an owned demo', current_database();
    END IF;
    IF settings.mode NOT IN ('inspect', 'seed', 'replace') OR
       NOT isfinite(settings.anchor) OR settings.anchor > (now() AT TIME ZONE 'UTC')::date THEN
        RAISE EXCEPTION 'Refusing: invalid demo mode or UTC anchor';
    END IF;
    IF settings.mode <> 'inspect' THEN
        SELECT * INTO STRICT marker FROM orbita_demo_control.dataset WHERE singleton FOR UPDATE;
        LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE;
    ELSE
        SELECT * INTO STRICT marker FROM orbita_demo_control.dataset WHERE singleton;
    END IF;
    IF EXISTS (
        SELECT 1 FROM users
        WHERE id <> ALL(marker.account_ids) OR email <> username || '@demo.orbita.invalid'
    ) THEN
        RAISE EXCEPTION 'Refusing: % contains accounts outside the seeded demo accounts', current_database();
    END IF;
    IF marker.version IS NULL AND (EXISTS (SELECT 1 FROM posts) OR
       EXISTS (SELECT 1 FROM activity_events) OR EXISTS (SELECT 1 FROM spring_session)) THEN
        RAISE EXCEPTION 'Refusing: unseeded demo % already contains activity, content or sessions', current_database();
    END IF;
    IF settings.mode = 'seed' AND marker.version IS NOT NULL THEN
        RAISE EXCEPTION 'Refusing to overwrite an existing demo without an explicit reset';
    END IF;
END
$$;

SELECT mode = 'inspect' AS inspect FROM demo_settings \gset
\if :inspect
SELECT 'dataset:' || coalesce(version::text, '') || '|' || coalesce(to_char(anchor, 'YYYY-MM-DD'), '')
FROM orbita_demo_control.dataset WHERE singleton;
ROLLBACK;
\quit
\endif

-- Previous synthetic content, signed-in sessions included.
DELETE FROM spring_session;
DELETE FROM activity_events;
DELETE FROM notifications;
DELETE FROM post_subscriptions;
DELETE FROM votes;
DELETE FROM comments;
DELETE FROM post_tags;
DELETE FROM posts;
DELETE FROM tags;
DELETE FROM users;

-- The seven default categories (V6), visible and as first seeded.
DELETE FROM categories WHERE slug NOT IN ('ai', 'gaming', 'politics', 'science', 'business', 'education', 'news');
UPDATE categories SET name = name || ' #' || id;
INSERT INTO categories (name, slug, description, display_order, is_visible)
VALUES ('AI / Tech', 'ai', NULL, 1, true),
       ('Gaming', 'gaming', NULL, 2, true),
       ('Politics', 'politics', NULL, 3, true),
       ('Science', 'science', NULL, 4, true),
       ('Business', 'business', NULL, 5, true),
       ('Education', 'education', NULL, 6, true),
       ('News', 'news', NULL, 7, true)
ON CONFLICT (slug) DO UPDATE
    SET name = EXCLUDED.name, description = NULL, display_order = EXCLUDED.display_order, is_visible = true;

-- Accounts: ten members (1-10) and one administrator. Password of all: see README.
-- Only demo_ana publishes its analytics summary; everyone else has the private default.
CREATE TEMP TABLE demo_users ON COMMIT DROP AS
SELECT n AS member, name
FROM unnest(ARRAY['ana', 'ben', 'cleo', 'dan', 'eva', 'finn', 'gia', 'hugo', 'iris', 'jon', 'admin'])
     WITH ORDINALITY AS u(name, n);

INSERT INTO users (username, email, password_hash, display_name, bio, role, analytics_summary_public,
                   created_at)
SELECT 'demo_' || u.name,
       'demo_' || u.name || '@demo.orbita.invalid',
       '$2a$10$QYURAD2mZNGS9cpmgch2MuADiZoj4.FWkeV8zZW/g1minexON5UpK',
       initcap(u.name) || ' (synthetic)',
       (ARRAY[
           'Organises repair cafes and tests what volunteers can actually use.',
           'Maps local public services and checks the assumptions behind the numbers.',
           'Documents trade-offs and turns experiments into short guides.',
           'Builds small games and shares reproducible playtests.',
           'Reads research papers and asks what the evidence can support.',
           'Runs a small workshop and keeps an eye on recurring costs.',
           'Teaches beginners and collects examples they can repeat.',
           'Brings the conversation back to the people affected by a decision.',
           'Checks details against sources and looks for overlooked cases.',
           'Tracks follow-up questions and reports what changed.',
           'Moderates the fictional community.'
       ])[u.member],
       CASE WHEN u.name = 'admin' THEN 'ADMIN' ELSE 'USER' END::user_role,
       u.name = 'ana',
       (s.anchor - 75)::timestamp AT TIME ZONE 'UTC'
FROM demo_users u, demo_settings s;

CREATE TEMP TABLE demo_user_ids ON COMMIT DROP AS
SELECT u.member, x.id
FROM demo_users u JOIN users x ON x.username = 'demo_' || u.name;

-- Days before the anchor and their post counts: quiet days, two peaks.
CREATE TEMP TABLE demo_days ON COMMIT DROP AS
SELECT k,
       CASE
           WHEN k IN (9, 10, 11, 25, 41, 42, 55) THEN 0
           WHEN k = 3 THEN 9
           WHEN k = 34 THEN 7
           ELSE 1 + (k * 7) % 4
       END AS posts
FROM generate_series(1, 69) AS k;

CREATE TEMP TABLE demo_posts ON COMMIT DROP AS
SELECT d.k, j,
       1 + (d.k * 3 + j) % 8 AS author,
       (d.k + 2 * j) % 8 AS category,
       CASE
           WHEN (d.k * 5 + j) % 23 = 0 THEN 'DRAFT'
           WHEN (d.k * 5 + j) % 23 = 11 THEN 'DELETED'
           WHEN (d.k * 5 + j) % 29 = 7 THEN 'LOCKED'
           ELSE 'PUBLISHED'
       END AS status,
       ((s.anchor - d.k)::timestamp AT TIME ZONE 'UTC') + interval '6 hours' + j * interval '47 minutes' AS created_at
FROM demo_days d
CROSS JOIN demo_settings s
CROSS JOIN LATERAL generate_series(0, d.posts - 1) AS j;

CREATE TEMP TABLE demo_topics ON COMMIT DROP AS
SELECT p.k, p.j, subject, angle,
       (ARRAY[
           'I tried this at a small volunteer event and wrote down what people could repeat without help.',
           'I put the figures in a table and checked which conclusions still hold when one assumption changes.',
           'I collected the alternatives and wrote a short checklist for choosing between them.',
           'I made two small prototypes and watched where first-time participants stopped or got confused.',
           'I compared the evidence behind the strongest claims and noted where the results are uncertain.',
           'I priced out the recurring work as well as the purchase so the cheapest headline was not the only figure.',
           'I used an example a beginner could finish in one sitting and kept the steps that prompted questions.',
           'I asked who would have to live with the decision and what they would need to make it work.'
       ])[p.author] AS voice
FROM demo_posts p
CROSS JOIN LATERAL (
    SELECT (ARRAY[
        'planning a quieter neighbourhood event', 'cataloguing borrowed tools', 'sharing a community space',
        'a local model for meeting notes', 'checking suggested tags by hand', 'power use in a home server',
        'playtesting a two-player puzzle', 'teaching movement in a platformer', 'making game menus readable',
        'comparing neighbourhood budgets', 'making consultation notes searchable', 'reviewing the local bus timetable',
        'measuring indoor air quality', 'logging urban bird sightings', 'repeating a small water-quality test',
        'booking jobs for a small workshop', 'tracking spare-part costs', 'deciding when a subscription pays off',
        'explaining SQL joins with a library catalogue', 'running a beginner coding club', 'giving feedback on a first project',
        'covering a library reopening', 'checking a local transit announcement', 'following a repair-cafe pilot'
    ])[1 + p.category * 3 + (p.k + p.j) % 3] AS subject,
    (ARRAY[
        'what to measure first', 'two approaches to compare', 'a low-cost starting point',
        'what the first trial missed', 'questions for the next trial', 'what changed after feedback',
        'a checklist for collaborators', 'where the time went'
    ])[1 + (p.k + 3 * p.j + p.author) % 8] AS angle
) editorial;

INSERT INTO posts (user_id, category_id, title, slug, content, status, created_at, last_activity_at)
SELECT a.id,
       c.id,
       '[Demo] ' || CASE
           WHEN (p.k, p.j) = (3, 0) THEN 'Which library hours should the neighbourhood budget protect?'
           WHEN (p.k, p.j) = (5, 1) THEN 'What we learned from the first repair café'
           ELSE initcap(left(t.subject, 1)) || substr(t.subject, 2) || ': ' || t.angle
       END,
       'demo-' || p.k || '-' || p.j,
       CASE
           WHEN (p.k, p.j) = (3, 0) THEN
               'The fictional district can fund six extra library hours a week. My tally from the pilot shows the strongest demand on Tuesday evenings. Would two late weekday sessions or one Saturday block serve more readers? I would like to compare visits per staffed hour and who can actually get there.'
           WHEN (p.k, p.j) = (5, 1) THEN
               'At our fictional repair café, we finished seven of twelve items. The queue moved once we added a check-in table, but two people left before we recorded why. Next month I want one volunteer to greet people and another to sort jobs by tools needed. What should we measure to tell whether this helps?'
           ELSE t.voice || E'\n\n' ||
               'For ' || t.subject || ', I want to focus on ' || t.angle || '. ' ||
               (ARRAY[
                   'What would be a useful comparison that we could repeat next month?',
                   'Which result would be strong enough for you to change the plan?',
                   'Has anyone tried this with a smaller group or a shorter time budget?',
                   'What should go in the handover notes so someone else can reproduce the result?'
               ])[1 + (p.k + p.j) % 4]
       END,
       p.status::post_status,
       p.created_at,
       p.created_at
FROM demo_posts p
JOIN demo_user_ids a ON a.member = p.author
JOIN demo_topics t USING (k, j)
LEFT JOIN categories c ON c.slug = (ARRAY['ai', 'gaming', 'politics', 'science', 'business', 'education', 'news'])[p.category];

CREATE TEMP TABLE demo_post_ids ON COMMIT DROP AS
SELECT p.*, x.id, p.status IN ('PUBLISHED', 'LOCKED') AS public
FROM demo_posts p JOIN posts x ON x.slug = 'demo-' || p.k || '-' || p.j;

-- Tie the tags to the subject area rather than cycling unrelated technologies.
INSERT INTO tags (name, slug, created_at)
SELECT t.name, t.name, (s.anchor - 75)::timestamp AT TIME ZONE 'UTC'
FROM unnest(ARRAY['community', 'ai', 'playtesting', 'civic-data', 'fieldwork',
                  'workshop', 'learning', 'local-news', 'analytics', 'testing']) AS t(name), demo_settings s;

INSERT INTO post_tags (post_id, tag_id, created_at, updated_at)
SELECT p.id, t.id, p.created_at, p.created_at
FROM demo_post_ids p
JOIN tags t ON t.slug = (ARRAY['community', 'ai', 'playtesting', 'civic-data', 'fieldwork',
                              'workshop', 'learning', 'local-news'])[p.category + 1]
    OR t.slug = CASE WHEN (p.k, p.j) = (5, 1) THEN 'community'
                     WHEN (p.k + p.j) % 2 = 1 THEN 'analytics' ELSE 'testing' END;

-- Comments on every post except drafts, on the post day and the days after; none on quiet days.
INSERT INTO comments (post_id, user_id, content, status, created_at, updated_at)
SELECT p.id, a.id,
       CASE
           WHEN (p.k, p.j, i) = (3, 0, 0) THEN
               'Tuesday evenings help people who work Saturdays, but the last bus leaves at 20:10. Could we count visits in the final half-hour separately?'
           WHEN (p.k, p.j, i) = (3, 0, 1) THEN
               'The pilot only sampled weekdays, so we have no Saturday baseline. I would try both schedules for a month and use the same tally sheet.'
           ELSE (ARRAY[
               'At our last event the bottleneck was the handover. I would test that step first.',
               'I would keep the two groups separate in the tally so a difference is visible.',
               'Could you publish the checklist alongside what you decided to leave out?',
               'I would run a short trial with someone who has never used the process.',
               'A second measurement on another day could show whether the result holds.',
               'Can we add the volunteer time to the cost before choosing the cheaper option?',
               'A worked example would make the instructions easier to try without help.',
               'Could we hear from the people who could not take part in the first trial?',
               'A brief note on where the figures came from would help others check the result.',
               'Can you report what changed after the next trial? I would like to compare outcomes.'
           ])[a.member] || ' That would be useful for ' || topic.subject || '.'
       END,
       CASE
           WHEN (p.k + p.j + i) % 13 = 0 THEN 'HIDDEN'
           WHEN (p.k + p.j + i) % 17 = 5 THEN 'DELETED'
           ELSE 'VISIBLE'
       END::comment_status,
       c.created_at, c.created_at
FROM demo_post_ids p
JOIN demo_topics topic USING (k, j)
CROSS JOIN demo_settings s
CROSS JOIN LATERAL generate_series(0, (p.k + 3 * p.j) % 4 - 1) AS i
CROSS JOIN LATERAL (SELECT ((s.anchor - (p.k - i))::timestamp AT TIME ZONE 'UTC') + interval '15 hours'
                               + i * interval '13 minutes' + p.j * interval '3 minutes' AS created_at) c
JOIN demo_user_ids a ON a.member = 1 + (p.k + p.j + i + 4) % 10
WHERE p.status <> 'DRAFT'
  AND p.k - i >= 1
  AND p.k - i NOT IN (SELECT k FROM demo_days WHERE posts = 0);

-- A second discussion and direct replies, keyed to the same publications as analytics.
INSERT INTO comments (post_id, user_id, content, created_at, updated_at)
SELECT p.id, a.id, story.body, timing.at, timing.at
FROM (VALUES
    (2, 16, 'Could check-in record the arrival time and when a volunteer starts? That would show whether the change actually shortens the queue.'),
    (3, 18, 'For people who leave early, offer a tick box for waiting, unavailable parts, or another reason. No names are needed.')
) story(member, hour, body)
JOIN demo_user_ids a USING (member)
JOIN demo_post_ids p ON (p.k, p.j) = (5, 1)
CROSS JOIN demo_settings s
CROSS JOIN LATERAL (SELECT ((s.anchor - p.k)::timestamp AT TIME ZONE 'UTC') +
                           story.hour * interval '1 hour' AS at) timing;

INSERT INTO comments (post_id, parent_id, user_id, content, created_at, updated_at)
SELECT p.id, parent.id, a.id, story.body, timing.at, timing.at
FROM (VALUES
    (3, 0, 2, 8, 17, 'Good point about the bus. I will add a last-half-hour column and record the time the last bus actually leaves.'),
    (5, 1, 1, 2, 19, 'I can put those two times on each job card and use Cleo’s anonymous tick boxes. Let us try it for one session before changing the rota.')
) story(k, j, member, reply_to, hour, body)
JOIN demo_user_ids a USING (member)
JOIN demo_user_ids replied ON replied.member = story.reply_to
JOIN demo_post_ids p USING (k, j)
JOIN comments parent ON parent.post_id = p.id AND parent.user_id = replied.id AND parent.status = 'VISIBLE'
CROSS JOIN demo_settings s
CROSS JOIN LATERAL (SELECT ((s.anchor - p.k)::timestamp AT TIME ZONE 'UTC') +
                           story.hour * interval '1 hour' AS at) timing;

INSERT INTO author_follows (follower_id, author_id, created_at, updated_at)
SELECT follower.id, author.id, since.at, since.at
FROM (VALUES (1, 2, 4), (2, 1, 6), (3, 1, 6), (9, 2, 4)) relation(follower, author, day)
JOIN demo_user_ids follower ON follower.member = relation.follower
JOIN demo_user_ids author ON author.member = relation.author
CROSS JOIN demo_settings s
CROSS JOIN LATERAL (SELECT (s.anchor - relation.day)::timestamp AT TIME ZONE 'UTC' AS at) since;

INSERT INTO post_subscriptions (user_id, post_id, created_at)
SELECT a.id, p.id, p.created_at + interval '1 hour'
FROM (VALUES (3, 0, 1), (3, 0, 8), (5, 1, 2), (5, 1, 3)) relation(k, j, member)
JOIN demo_user_ids a USING (member)
JOIN demo_post_ids p USING (k, j);

-- Votes on public posts by other members.
INSERT INTO votes (user_id, post_id, vote_type, created_at, updated_at)
SELECT v.id, p.id,
       CASE WHEN (p.k + v.member) % 4 = 0 THEN 'DOWN' ELSE 'UP' END::vote_type,
       p.created_at + interval '1 hour' + v.member * interval '1 minute',
       p.created_at + interval '1 hour' + v.member * interval '1 minute'
FROM demo_post_ids p
JOIN demo_user_ids v ON v.member BETWEEN 1 AND 10 AND v.member <> p.author
WHERE p.public AND (p.k * p.j + v.member) % 3 = 0;

-- Openings of public posts on the post day and the two days after, with two peaks.
INSERT INTO activity_events (user_id, event_type, entity_type, entity_id, opening_id, created_at, updated_at)
SELECT r.id, 'POST_VIEWED', 'POST', p.id,
       md5('orbita-demo-opening:' || p.k || ':' || p.j || ':' || t)::uuid,
       o.created_at, o.created_at
FROM demo_post_ids p
CROSS JOIN demo_settings s
CROSS JOIN LATERAL generate_series(0,
        CASE WHEN p.k = 3 AND p.j = 0 THEN 40 WHEN p.k = 34 AND p.j = 0 THEN 25 ELSE 1 + (p.k + p.j) % 5 END - 1) AS t
CROSS JOIN LATERAL (SELECT ((s.anchor - (p.k - t % 3))::timestamp AT TIME ZONE 'UTC') + interval '16 hours'
                               + t * interval '1 minute' AS created_at) o
LEFT JOIN demo_user_ids r ON t % 3 = 0 AND r.member = 1 + (p.k + t) % 10
WHERE p.public AND p.k - t % 3 >= 1;

-- Openings are measured over the whole synthetic history, from its first day.
UPDATE analytics_collection_starts
SET collected_from = (s.anchor - 69)::timestamp AT TIME ZONE 'UTC'
FROM demo_settings s
WHERE event_type = 'POST_VIEWED';

-- Counters as the application keeps them; updated_at as of creation.
UPDATE posts x
SET view_count = (SELECT count(*) FROM activity_events e WHERE e.event_type = 'POST_VIEWED' AND e.entity_id = x.id),
    comment_count = (SELECT count(*) FROM comments c WHERE c.post_id = x.id AND c.status <> 'DELETED'),
    vote_score = (SELECT coalesce(sum(CASE WHEN v.vote_type = 'UP' THEN 1 ELSE -1 END), 0)
                  FROM votes v WHERE v.post_id = x.id),
    last_activity_at = greatest(x.created_at, (SELECT max(c.created_at) FROM comments c
                                               WHERE c.post_id = x.id AND c.status <> 'DELETED')),
    updated_at = x.created_at;

UPDATE users x
SET post_count = (SELECT count(*) FROM posts p WHERE p.user_id = x.id AND p.status IN ('PUBLISHED', 'LOCKED')),
    comment_count = (SELECT count(*) FROM comments c WHERE c.user_id = x.id AND c.status <> 'DELETED'),
    updated_at = x.created_at;

UPDATE tags x
SET post_count = (SELECT count(*) FROM post_tags pt JOIN posts p ON p.id = pt.post_id
                  WHERE pt.tag_id = x.id AND p.status IN ('PUBLISHED', 'LOCKED')),
    updated_at = x.created_at;

UPDATE orbita_demo_control.dataset d
SET version = 2,
    anchor = s.anchor,
    account_ids = ARRAY(SELECT id FROM demo_user_ids ORDER BY member)
FROM demo_settings s
WHERE d.singleton;

COMMIT;

SELECT 'dataset:' || version || '|' || to_char(anchor, 'YYYY-MM-DD')
FROM orbita_demo_control.dataset WHERE singleton;
