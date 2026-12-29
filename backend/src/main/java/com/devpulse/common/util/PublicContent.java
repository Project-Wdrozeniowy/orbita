package com.devpulse.common.util;

/**
 * SQL conditions for content that readers may see, shared by the native
 * queries. They take the name or alias the table has in the query.
 */
public final class PublicContent {

    /**
     * Username of the placeholder that owns what is left of erased accounts.
     * Too short to be registered.
     */
    public static final String ERASED_ACCOUNT = "-";

    private PublicContent() {
    }

    /** The author of the row has not asked for the deletion of their account, and it was not erased. */
    public static String authorShown(String table) {
        return table + ".user_id NOT IN (SELECT id FROM users WHERE deletion_deadline IS NOT NULL)";
    }

    /** Published and locked posts, unless the author's account is pending deletion. */
    public static String post(String table) {
        return table + ".status IN ('PUBLISHED', 'LOCKED') AND " + authorShown(table);
    }

    /** Visible comments, unless the author's account is pending deletion. */
    public static String comment(String table) {
        return table + ".status = 'VISIBLE' AND " + authorShown(table);
    }
}
