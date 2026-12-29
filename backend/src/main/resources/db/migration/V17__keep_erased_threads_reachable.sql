-- V17: erased posts stay reachable through their old link (PWDRZ-223).
--
-- Erasure gives a post a neutral slug, because the old one repeats the title.
-- Only the SHA-256 of the old slug is kept, so that the old link still finds
-- the discussion and no new post can take that link over.

ALTER TABLE posts ADD COLUMN erased_slug_hash VARCHAR(64) UNIQUE;

COMMENT ON COLUMN posts.erased_slug_hash IS 'SHA-256 (hex) of the slug before the erasure of the author''s account; NULL for other posts';
