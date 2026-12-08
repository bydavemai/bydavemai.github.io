-- Visitor hot takes for the hidden Thoughts view. New rows wait with
-- approved = 0 until reviewed (see review.sh).
CREATE TABLE IF NOT EXISTS takes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0,
    ip_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS takes_approved ON takes (approved, id);
CREATE INDEX IF NOT EXISTS takes_ip_time ON takes (ip_hash, created_at);
