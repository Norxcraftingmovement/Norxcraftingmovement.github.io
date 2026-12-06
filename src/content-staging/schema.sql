CREATE TABLE content_batches (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 batch_id TEXT NOT NULL UNIQUE,
 kind TEXT NOT NULL CHECK(kind IN ('race','article')),
 sender TEXT NOT NULL,
 received_at TEXT NOT NULL,
 payload TEXT NOT NULL,
 digest TEXT NOT NULL
);
CREATE TABLE editor_feedback (
 article_id TEXT NOT NULL,
 batch_id TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('reviewed','revise')),
 note TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(article_id,batch_id)
);

CREATE TABLE content_environment (
 environment TEXT PRIMARY KEY CHECK(environment = 'staging')
);
INSERT INTO content_environment(environment) VALUES ('staging');
