-- V15: who follows whom.
--
-- Separate from post_subscriptions, which are about discussions. A relation is
-- kept while the author's account is inactive, so it comes back with the
-- account, and goes away for good with either account.

CREATE TABLE author_follows (
    follower_id BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id   BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, author_id),
    CONSTRAINT author_follows_not_self CHECK (follower_id <> author_id)
);

CREATE INDEX idx_author_follows_author_id ON author_follows(author_id);

CREATE TRIGGER author_follows_set_updated_at
    BEFORE UPDATE ON author_follows
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
