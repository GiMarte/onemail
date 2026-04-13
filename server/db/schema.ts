import type Database from 'better-sqlite3'

export function applySchema(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      address TEXT NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      credentials_json TEXT NOT NULL,
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_thread_id TEXT,
      subject TEXT NOT NULL,
      snippet TEXT NOT NULL,
      participants_json TEXT NOT NULL,
      last_message_at TEXT NOT NULL,
      unread_count INTEGER NOT NULL,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      provider_message_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      from_address TEXT NOT NULL,
      to_json TEXT NOT NULL,
      cc_json TEXT NOT NULL,
      bcc_json TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      is_read INTEGER NOT NULL,
      direction TEXT NOT NULL,
      message_id_header TEXT,
      in_reply_to TEXT,
      references_json TEXT NOT NULL,
      FOREIGN KEY (thread_id) REFERENCES threads(id) ON DELETE CASCADE,
      FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      provider_ref TEXT NOT NULL,
      FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS threads_account_id_idx ON threads (account_id);
    CREATE INDEX IF NOT EXISTS threads_last_message_idx ON threads (last_message_at DESC);
    CREATE INDEX IF NOT EXISTS messages_thread_id_idx ON messages (thread_id);
    CREATE INDEX IF NOT EXISTS messages_account_id_idx ON messages (account_id);
    CREATE INDEX IF NOT EXISTS attachments_message_id_idx ON attachments (message_id);
  `)

  const threadColumns = database
    .prepare(`PRAGMA table_info(threads)`)
    .all() as Array<{ name: string }>

  if (!threadColumns.some((column) => column.name === 'provider_thread_id')) {
    database.exec(`ALTER TABLE threads ADD COLUMN provider_thread_id TEXT`)
  }

  database.exec(
    `CREATE INDEX IF NOT EXISTS threads_provider_thread_id_idx ON threads (provider_thread_id);`,
  )
}
