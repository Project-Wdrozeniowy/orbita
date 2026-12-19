-- A pending account deletion (PWDRZ-222): set 14 days after the owner's confirmation, cleared on
-- cancellation. While it is set the account and its content are hidden; its rows stay unchanged.
ALTER TABLE users ADD COLUMN deletion_deadline TIMESTAMPTZ;
ALTER TABLE users ADD CONSTRAINT users_pending_deletion_inactive_check
    CHECK (deletion_deadline IS NULL OR status <> 'ACTIVE');
CREATE INDEX idx_users_deletion_deadline ON users (deletion_deadline) WHERE deletion_deadline IS NOT NULL;
