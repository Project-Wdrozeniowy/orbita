-- Mounted only into the dedicated Compose PostgreSQL init directory.
-- Keep this outside public, which is owned by Flyway.
CREATE SCHEMA orbita_demo_control;

CREATE TABLE orbita_demo_control.dataset (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    version integer,
    anchor date,
    account_ids bigint[] NOT NULL DEFAULT '{}',
    CHECK ((version IS NULL) = (anchor IS NULL))
);

INSERT INTO orbita_demo_control.dataset DEFAULT VALUES;
