import type {
  AttachmentSummary,
  MessageDetail,
  ThreadDetail,
  ThreadSummary,
} from '../../../shared/mail.js'
import type { SqliteDatabase } from '../database.js'

export interface StoredThreadSnapshot {
  thread: ThreadSummary
  messages: MessageDetail[]
}

type ThreadRow = {
  id: string
  account_id: string
  account_address: string
  provider: ThreadSummary['provider']
  provider_thread_id: string | null
  subject: string
  snippet: string
  participants_json: string
  last_message_at: string
  unread_count: number
}

type MessageRow = {
  id: string
  thread_id: string
  account_id: string
  provider_message_id: string
  subject: string
  from_address: string
  to_json: string
  cc_json: string
  bcc_json: string
  body_text: string
  body_html: string
  sent_at: string
  is_read: number
  direction: MessageDetail['direction']
  message_id_header: string | null
  in_reply_to: string | null
  references_json: string
}

type AttachmentRow = {
  id: string
  file_name: string
  mime_type: string
  size: number
  provider_ref: string
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T
}

function mapThreadRow(row: ThreadRow): ThreadSummary {
  return {
    id: row.id,
    accountId: row.account_id,
    accountAddress: row.account_address,
    provider: row.provider,
    providerThreadId: row.provider_thread_id ?? undefined,
    subject: row.subject,
    snippet: row.snippet,
    participants: parseJson<string[]>(row.participants_json),
    lastMessageAt: row.last_message_at,
    unreadCount: row.unread_count,
  }
}

function mapAttachmentRow(row: AttachmentRow): AttachmentSummary {
  return {
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    size: row.size,
    providerRef: row.provider_ref,
  }
}

export class MailboxRepository {
  private readonly database: SqliteDatabase

  constructor(database: SqliteDatabase) {
    this.database = database
  }

  replaceAccountMailbox(accountId: string, snapshots: StoredThreadSnapshot[]) {
    const insertThread = this.database.prepare(
      `
        INSERT INTO threads (
          id,
          account_id,
          provider,
          provider_thread_id,
          subject,
          snippet,
          participants_json,
          last_message_at,
          unread_count
        ) VALUES (
          @id,
          @accountId,
          @provider,
          @providerThreadId,
          @subject,
          @snippet,
          @participantsJson,
          @lastMessageAt,
          @unreadCount
        )
      `,
    )

    const insertMessage = this.database.prepare(
      `
        INSERT INTO messages (
          id,
          thread_id,
          account_id,
          provider_message_id,
          subject,
          from_address,
          to_json,
          cc_json,
          bcc_json,
          body_text,
          body_html,
          sent_at,
          is_read,
          direction,
          message_id_header,
          in_reply_to,
          references_json
        ) VALUES (
          @id,
          @threadId,
          @accountId,
          @providerMessageId,
          @subject,
          @from,
          @toJson,
          @ccJson,
          @bccJson,
          @bodyText,
          @bodyHtml,
          @sentAt,
          @isRead,
          @direction,
          @messageIdHeader,
          @inReplyTo,
          @referencesJson
        )
      `,
    )

    const insertAttachment = this.database.prepare(
      `
        INSERT INTO attachments (
          id,
          message_id,
          file_name,
          mime_type,
          size,
          provider_ref
        ) VALUES (
          @id,
          @messageId,
          @fileName,
          @mimeType,
          @size,
          @providerRef
        )
      `,
    )

    const transaction = this.database.transaction((rows: StoredThreadSnapshot[]) => {
      this.database
        .prepare(
          `
            DELETE FROM attachments
            WHERE message_id IN (
              SELECT id FROM messages WHERE account_id = ?
            )
          `,
        )
        .run(accountId)

      this.database.prepare(`DELETE FROM messages WHERE account_id = ?`).run(accountId)
      this.database.prepare(`DELETE FROM threads WHERE account_id = ?`).run(accountId)

      for (const snapshot of rows) {
        insertThread.run({
          ...snapshot.thread,
          participantsJson: JSON.stringify(snapshot.thread.participants),
        })

        for (const message of snapshot.messages) {
          insertMessage.run({
            ...message,
            threadId: snapshot.thread.id,
            toJson: JSON.stringify(message.to),
            ccJson: JSON.stringify(message.cc),
            bccJson: JSON.stringify(message.bcc),
            isRead: message.isRead ? 1 : 0,
            messageIdHeader: message.messageIdHeader,
            inReplyTo: message.inReplyTo,
            referencesJson: JSON.stringify(message.references),
          })

          for (const attachment of message.attachments) {
            insertAttachment.run({
              ...attachment,
              messageId: message.id,
            })
          }
        }
      }
    })

    transaction(snapshots)
  }

  listThreads() {
    const rows = this.database
      .prepare(
        `
          SELECT
            threads.id,
            threads.account_id,
            accounts.address AS account_address,
            threads.provider,
            threads.provider_thread_id,
            threads.subject,
            threads.snippet,
            threads.participants_json,
            threads.last_message_at,
            threads.unread_count
          FROM threads
          INNER JOIN accounts ON accounts.id = threads.account_id
          ORDER BY threads.last_message_at DESC, threads.id ASC
        `,
      )
      .all() as ThreadRow[]

    return rows.map(mapThreadRow)
  }

  getThread(threadId: string) {
    const threadRow = this.database
      .prepare(
        `
          SELECT
            threads.id,
            threads.account_id,
            accounts.address AS account_address,
            threads.provider,
            threads.provider_thread_id,
            threads.subject,
            threads.snippet,
            threads.participants_json,
            threads.last_message_at,
            threads.unread_count
          FROM threads
          INNER JOIN accounts ON accounts.id = threads.account_id
          WHERE threads.id = ?
        `,
      )
      .get(threadId) as ThreadRow | undefined

    if (!threadRow) {
      return null
    }

    const messageRows = this.database
      .prepare(
        `
          SELECT
            id,
            thread_id,
            account_id,
            provider_message_id,
            subject,
            from_address,
            to_json,
            cc_json,
            bcc_json,
            body_text,
            body_html,
            sent_at,
            is_read,
            direction,
            message_id_header,
            in_reply_to,
            references_json
          FROM messages
          WHERE thread_id = ?
          ORDER BY sent_at ASC, id ASC
        `,
      )
      .all(threadId) as MessageRow[]

    const messages = messageRows.map((messageRow) => {
      const attachmentRows = this.database
        .prepare(
          `
            SELECT
              id,
              file_name,
              mime_type,
              size,
              provider_ref
            FROM attachments
            WHERE message_id = ?
            ORDER BY id ASC
          `,
        )
        .all(messageRow.id) as AttachmentRow[]

      return {
        id: messageRow.id,
        threadId: messageRow.thread_id,
        accountId: messageRow.account_id,
        providerMessageId: messageRow.provider_message_id,
        direction: messageRow.direction,
        subject: messageRow.subject,
        from: messageRow.from_address,
        to: parseJson<string[]>(messageRow.to_json),
        cc: parseJson<string[]>(messageRow.cc_json),
        bcc: parseJson<string[]>(messageRow.bcc_json),
        messageIdHeader: messageRow.message_id_header,
        inReplyTo: messageRow.in_reply_to,
        references: parseJson<string[]>(messageRow.references_json),
        bodyText: messageRow.body_text,
        bodyHtml: messageRow.body_html,
        sentAt: messageRow.sent_at,
        isRead: Boolean(messageRow.is_read),
        attachments: attachmentRows.map(mapAttachmentRow),
      } satisfies MessageDetail
    })

    return {
      thread: mapThreadRow(threadRow),
      messages,
    } satisfies ThreadDetail
  }

  getThreadActionContext(threadId: string) {
    const detail = this.getThread(threadId)

    if (!detail) {
      return null
    }

    return {
      thread: detail.thread,
      providerMessageIds: detail.messages.map((message) => message.providerMessageId),
    }
  }

  markThreadAsRead(threadId: string) {
    const transaction = this.database.transaction((currentThreadId: string) => {
      this.database
        .prepare(
          `
            UPDATE messages
            SET is_read = 1
            WHERE thread_id = ?
          `,
        )
        .run(currentThreadId)

      this.database
        .prepare(
          `
            UPDATE threads
            SET unread_count = 0
            WHERE id = ?
          `,
        )
        .run(currentThreadId)
    })

    transaction(threadId)
  }

  removeThread(threadId: string) {
    this.database.prepare(`DELETE FROM threads WHERE id = ?`).run(threadId)
  }

  getAttachmentById(attachmentId: string) {
    const row = this.database
      .prepare(
        `
          SELECT
            attachments.id,
            attachments.file_name,
            attachments.mime_type,
            attachments.provider_ref,
            messages.account_id
          FROM attachments
          INNER JOIN messages ON messages.id = attachments.message_id
          WHERE attachments.id = ?
        `,
      )
      .get(attachmentId) as
      | {
          id: string
          file_name: string
          mime_type: string
          provider_ref: string
          account_id: string
        }
      | undefined

    if (!row) {
      return null
    }

    return {
      id: row.id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      providerRef: row.provider_ref,
      accountId: row.account_id,
    }
  }
}
