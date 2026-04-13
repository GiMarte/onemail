import type { AccountStatus, MailProvider } from '../../../shared/mail.js'
import type { SqliteDatabase } from '../database.js'

export interface StoredAccount {
  id: string
  provider: MailProvider
  address: string
  displayName: string
  status: AccountStatus
  authType: 'oauth' | 'app_password'
  credentials: Record<string, unknown>
  lastSyncAt: string | null
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T
}

export class AccountRepository {
  private readonly database: SqliteDatabase

  constructor(database: SqliteDatabase) {
    this.database = database
  }

  save(account: StoredAccount) {
    this.database
      .prepare(
        `
          INSERT INTO accounts (
            id,
            provider,
            address,
            display_name,
            status,
            auth_type,
            credentials_json,
            last_sync_at
          )
          VALUES (
            @id,
            @provider,
            @address,
            @displayName,
            @status,
            @authType,
            @credentialsJson,
            @lastSyncAt
          )
          ON CONFLICT(id) DO UPDATE SET
            provider = excluded.provider,
            address = excluded.address,
            display_name = excluded.display_name,
            status = excluded.status,
            auth_type = excluded.auth_type,
            credentials_json = excluded.credentials_json,
            last_sync_at = excluded.last_sync_at
        `,
      )
      .run({
        ...account,
        credentialsJson: JSON.stringify(account.credentials),
      })
  }

  getById(id: string) {
    const row = this.database
      .prepare(
        `
          SELECT
            id,
            provider,
            address,
            display_name,
            status,
            auth_type,
            credentials_json,
            last_sync_at
          FROM accounts
          WHERE id = ?
        `,
      )
      .get(id) as
      | {
          id: string
          provider: MailProvider
          address: string
          display_name: string
          status: AccountStatus
          auth_type: 'oauth' | 'app_password'
          credentials_json: string
          last_sync_at: string | null
        }
      | undefined

    if (!row) {
      return null
    }

    return {
      id: row.id,
      provider: row.provider,
      address: row.address,
      displayName: row.display_name,
      status: row.status,
      authType: row.auth_type,
      credentials: parseJson<Record<string, unknown>>(row.credentials_json),
      lastSyncAt: row.last_sync_at,
    } satisfies StoredAccount
  }

  list() {
    const rows = this.database
      .prepare(
        `
          SELECT
            id,
            provider,
            address,
            display_name,
            status,
            auth_type,
            credentials_json,
            last_sync_at
          FROM accounts
          ORDER BY address ASC
        `,
      )
      .all() as Array<{
      id: string
      provider: MailProvider
      address: string
      display_name: string
      status: AccountStatus
      auth_type: 'oauth' | 'app_password'
      credentials_json: string
      last_sync_at: string | null
    }>

    return rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      address: row.address,
      displayName: row.display_name,
      status: row.status,
      authType: row.auth_type,
      credentials: parseJson<Record<string, unknown>>(row.credentials_json),
      lastSyncAt: row.last_sync_at,
    }))
  }

  remove(id: string) {
    this.database.prepare(`DELETE FROM accounts WHERE id = ?`).run(id)
  }

  touchSync(id: string, lastSyncAt: string) {
    this.database
      .prepare(
        `
          UPDATE accounts
          SET last_sync_at = ?
          WHERE id = ?
        `,
      )
      .run(lastSyncAt, id)
  }
}
