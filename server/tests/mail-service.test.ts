import { afterEach, describe, expect, it } from 'vitest'

import { createDatabase } from '../db/database.js'
import { AccountRepository } from '../db/repositories/account-repository.js'
import { MailboxRepository } from '../db/repositories/mailbox-repository.js'
import { MailService } from '../services/mail-service.js'

const databases: Array<ReturnType<typeof createDatabase>> = []

afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close()
  }
})

describe('MailService', () => {
  it('persists sync results and reconstructs unified inbox rows ordered by last message date', () => {
    const database = createDatabase(':memory:')
    const accounts = new AccountRepository(database)
    const mailbox = new MailboxRepository(database)
    const service = new MailService(accounts, mailbox)

    databases.push(database)

    service.saveProviderSnapshot({
      account: {
        id: 'acct-one',
        provider: 'gmail',
        address: 'one@gmail.com',
        displayName: 'One Gmail',
        status: 'connected',
        authType: 'oauth',
        credentials: {},
        lastSyncAt: null,
      },
      messages: [
        {
          providerMessageId: 'gmail-msg-1',
          providerThreadId: 'gmail-thread-1',
          subject: 'First thread',
          snippet: 'Older thread',
          from: 'friend@example.com',
          to: ['one@gmail.com'],
          cc: [],
          bcc: [],
          bodyText: 'Older thread',
          bodyHtml: '<p>Older thread</p>',
          sentAt: '2026-04-08T09:00:00.000Z',
          isRead: false,
          direction: 'incoming',
          messageIdHeader: '<gmail-msg-1@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [],
        },
      ],
      syncedAt: '2026-04-08T09:05:00.000Z',
    })

    service.saveProviderSnapshot({
      account: {
        id: 'acct-two',
        provider: 'yahoo',
        address: 'two@yahoo.com',
        displayName: 'Two Yahoo',
        status: 'connected',
        authType: 'app_password',
        credentials: {},
        lastSyncAt: null,
      },
      messages: [
        {
          providerMessageId: 'yahoo-msg-1',
          subject: 'Second thread',
          snippet: 'Newer thread',
          from: 'boss@example.com',
          to: ['two@yahoo.com'],
          cc: [],
          bcc: [],
          bodyText: 'Newer thread',
          bodyHtml: '<p>Newer thread</p>',
          sentAt: '2026-04-08T10:00:00.000Z',
          isRead: true,
          direction: 'incoming',
          messageIdHeader: '<yahoo-msg-1@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [
            {
              id: 'attachment-1',
              fileName: 'brief.pdf',
              mimeType: 'application/pdf',
              size: 1234,
              providerRef: 'part-1',
            },
          ],
        },
      ],
      syncedAt: '2026-04-08T10:05:00.000Z',
    })

    const inbox = service.listThreads()

    expect(inbox).toHaveLength(2)
    expect(inbox.map((thread) => thread.accountId)).toEqual(['acct-two', 'acct-one'])

    const detail = service.getThreadDetail(inbox[0].id)

    expect(detail.thread.accountAddress).toBe('two@yahoo.com')
    expect(detail.messages).toHaveLength(1)
    expect(detail.messages[0].attachments[0].fileName).toBe('brief.pdf')
  })

  it('selects the owning account when replying from a thread', () => {
    const database = createDatabase(':memory:')
    const accounts = new AccountRepository(database)
    const mailbox = new MailboxRepository(database)
    const service = new MailService(accounts, mailbox)

    databases.push(database)

    service.saveProviderSnapshot({
      account: {
        id: 'acct-reply',
        provider: 'gmail',
        address: 'reply@gmail.com',
        displayName: 'Reply Gmail',
        status: 'connected',
        authType: 'oauth',
        credentials: {},
        lastSyncAt: null,
      },
      messages: [
        {
          providerMessageId: 'gmail-msg-reply',
          providerThreadId: 'gmail-thread-reply',
          subject: 'Reply me',
          snippet: 'Reply body',
          from: 'team@example.com',
          to: ['reply@gmail.com'],
          cc: [],
          bcc: [],
          bodyText: 'Reply body',
          bodyHtml: '<p>Reply body</p>',
          sentAt: '2026-04-08T11:00:00.000Z',
          isRead: false,
          direction: 'incoming',
          messageIdHeader: '<reply-source@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [],
        },
      ],
      syncedAt: '2026-04-08T11:05:00.000Z',
    })

    const inbox = service.listThreads()
    const account = service.selectReplyAccount(inbox[0].id)

    expect(account?.id).toBe('acct-reply')
    expect(account?.address).toBe('reply@gmail.com')
  })
})
