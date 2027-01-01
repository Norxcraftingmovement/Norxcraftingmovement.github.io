-- [Claude] Undo release.sql: the 11 rows get back the article text and updated_at saved in journal_articles_backup_20270101.
UPDATE journal_articles SET article = (SELECT b.article FROM journal_articles_backup_20270101 b WHERE b.id = journal_articles.id),
  updated_at = (SELECT b.updated_at FROM journal_articles_backup_20270101 b WHERE b.id = journal_articles.id), updated_by = 'claude:journal-11-rollback'
  WHERE id IN (SELECT id FROM journal_articles_backup_20270101);
SELECT slug, json_extract(article,'$.title') AS title FROM journal_articles WHERE id IN (SELECT id FROM journal_articles_backup_20270101);
