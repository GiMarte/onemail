import { Buffer } from 'node:buffer'

import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createServerApp } from '../app.js'
import type { ServerConfig } from '../config.js'
import { createDatabase } from '../db/database.js'
import { AccountRepository } from '../db/repositories/account-repository.js'
import { MailboxRepository } from '../db/repositories/mailbox-repository.js'
import type { ProviderRegistry } from '../providers/provider-types.js'
import { MailService } from '../services/mail-service.js'
import { createTestAccountService } from './helpers/account-service-test-helpers.js'

const databases: Array<ReturnType<typeof createDatabase>> = []

afterEach(() => {
  for (const database of databases.splice(0)) {
    database.close()
  }
})

function createTestConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 4310,
    host: '127.0.0.1',
    clientOrigin: 'http://localhost:5173',
    storagePath: ':memory:',
    gmailRedirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
    yahooRedirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    ...overrides,
  }
}

function createMailRouteContext() {
  const database = createDatabase(':memory:')
  const accountRepository = new AccountRepository(database)
  const mailboxRepository = new MailboxRepository(database)
  const providers: ProviderRegistry = {
    gmail: {
      startOAuth: vi.fn(),
      completeOAuth: vi.fn(),
      syncInbox: vi.fn().mockResolvedValue({
        messages: [],
        syncedAt: '2026-04-08T12:00:00.000Z',
      }),
      sendCompose: vi.fn().mockResolvedValue(undefined),
      sendReply: vi.fn().mockResolvedValue(undefined),
      markThreadRead: vi.fn().mockResolvedValue(undefined),
      archiveThread: vi.fn().mockResolvedValue(undefined),
      deleteThread: vi.fn().mockResolvedValue(undefined),
      downloadAttachment: vi.fn().mockResolvedValue({
        fileName: 'gmail.txt',
        mimeType: 'text/plain',
        content: Buffer.from('gmail attachment', 'utf8'),
      }),
      disconnect: vi.fn().mockResolvedValue(undefined),
    },
    yahoo: {
      startOAuth: vi.fn(),
      completeOAuth: vi.fn(),
      connect: vi.fn(),
      syncInbox: vi.fn().mockResolvedValue({
        messages: [],
        syncedAt: '2026-04-08T12:00:00.000Z',
      }),
      sendCompose: vi.fn().mockResolvedValue(undefined),
      sendReply: vi.fn().mockResolvedValue(undefined),
      markThreadRead: vi.fn().mockResolvedValue(undefined),
      archiveThread: vi.fn().mockResolvedValue(undefined),
      deleteThread: vi.fn().mockResolvedValue(undefined),
      downloadAttachment: vi.fn().mockResolvedValue({
        fileName: 'brief.pdf',
        mimeType: 'application/pdf',
        content: Buffer.from('pdf-body', 'utf8'),
      }),
      disconnect: vi.fn().mockResolvedValue(undefined),
    },
  }
  const mailService = new MailService(accountRepository, mailboxRepository, providers)
  const accountService = createTestAccountService(accountRepository)
  const app = createServerApp({
    config: createTestConfig(),
    accountService,
    mailService,
  })

  databases.push(database)

  mailService.saveProviderSnapshot({
    account: {
      id: 'acct-gmail',
      provider: 'gmail',
      address: 'gmail@example.com',
      displayName: 'Gmail',
      status: 'connected',
      authType: 'oauth',
      credentials: {
        accessToken: 'token',
      },
      lastSyncAt: null,
    },
    messages: [
      {
        providerMessageId: 'gmail-message-1',
        providerThreadId: 'gmail-thread-1',
        subject: 'First thread',
        snippet: 'Older gmail thread',
        from: 'friend@example.com',
        to: ['gmail@example.com'],
        cc: [],
        bcc: [],
        bodyText: 'Older gmail thread',
        bodyHtml: '<p>Older gmail thread</p>',
        sentAt: '2026-04-08T09:00:00.000Z',
        isRead: false,
        direction: 'incoming',
        messageIdHeader: '<gmail-message-1@example.com>',
        inReplyTo: null,
        references: [],
        attachments: [],
      },
    ],
    syncedAt: '2026-04-08T09:05:00.000Z',
  })

  mailService.saveProviderSnapshot({
    account: {
      id: 'acct-yahoo',
      provider: 'yahoo',
      address: 'yahoo@example.com',
      displayName: 'Yahoo',
      status: 'connected',
      authType: 'app_password',
      credentials: {
        appPassword: 'secret',
      },
      lastSyncAt: null,
    },
    messages: [
      {
        providerMessageId: '77',
        subject: 'Second thread',
        snippet: 'Newer yahoo thread',
        from: 'boss@example.com',
        to: ['yahoo@example.com'],
        cc: [],
        bcc: [],
        bodyText: 'Newer yahoo thread',
        bodyHtml: '<p>Newer yahoo thread</p>',
        sentAt: '2026-04-08T10:00:00.000Z',
        isRead: false,
        direction: 'incoming',
        messageIdHeader: '<yahoo-message-77@example.com>',
        inReplyTo: null,
        references: [],
        attachments: [
          {
            id: 'attachment-1',
            fileName: 'brief.pdf',
            mimeType: 'application/pdf',
            size: 1234,
            providerRef: '77:checksum-1',
          },
        ],
      },
    ],
    syncedAt: '2026-04-08T10:05:00.000Z',
  })

  return { app, providers, mailService }
}

describe('mail routes', () => {
  it('returns unified inbox rows ordered by latest message', async () => {
    const { app } = createMailRouteContext()

    const response = await request(app).get('/api/mail/threads')

    expect(response.status).toBe(200)
    expect(response.body.threads).toHaveLength(2)
    expect(response.body.threads.map((thread: { accountId: string }) => thread.accountId)).toEqual([
      'acct-yahoo',
      'acct-gmail',
    ])
  })

  it('returns thread detail including attachments metadata', async () => {
    const { app, mailService } = createMailRouteContext()
    const threadId = mailService.listThreads()[0].id

    const response = await request(app).get(`/api/mail/threads/${threadId}`)

    expect(response.status).toBe(200)
    expect(response.body.messages[0].attachments[0].fileName).toBe('brief.pdf')
  })

  it('executes reply on the owning account only', async () => {
    const { app, mailService, providers } = createMailRouteContext()
    const gmailThread = mailService
      .listThreads()
      .find((thread) => thread.accountId === 'acct-gmail')

    const response = await request(app)
      .post('/api/mail/reply')
      .set('Origin', 'http://localhost:5173')
      .send({
        threadId: gmailThread?.id,
        bodyText: 'Reply body',
        bodyHtml: '<p>Reply body</p>',
      })

    expect(response.status).toBe(200)
    expect(providers.gmail.sendReply).toHaveBeenCalledTimes(1)
    expect(providers.yahoo.sendReply).not.toHaveBeenCalled()
  })

  it('executes compose from an explicitly selected account', async () => {
    const { app, providers } = createMailRouteContext()

    const response = await request(app)
      .post('/api/mail/compose')
      .set('Origin', 'http://localhost:5173')
      .send({
        accountId: 'acct-yahoo',
        to: ['friend@example.com'],
        cc: [],
        bcc: [],
        subject: 'Compose',
        bodyText: 'Compose body',
        bodyHtml: '<p>Compose body</p>',
      })

    expect(response.status).toBe(200)
    expect(providers.yahoo.sendCompose).toHaveBeenCalledTimes(1)
    expect(providers.gmail.sendCompose).not.toHaveBeenCalled()
  })

  it('propagates mark read, archive, and delete to provider adapters', async () => {
    const readContext = createMailRouteContext()
    const gmailThread = readContext.mailService
      .listThreads()
      .find((thread) => thread.accountId === 'acct-gmail')
    const readResponse = await request(readContext.app)
      .post('/api/mail/actions/read')
      .set('Origin', 'http://localhost:5173')
      .send({
        threadId: gmailThread?.id,
      })

    const archiveContext = createMailRouteContext()
    const yahooThreadForArchive = archiveContext.mailService
      .listThreads()
      .find((thread) => thread.accountId === 'acct-yahoo')
    const archiveResponse = await request(archiveContext.app)
      .post('/api/mail/actions/archive')
      .set('Origin', 'http://localhost:5173')
      .send({
        threadId: yahooThreadForArchive?.id,
      })

    const deleteContext = createMailRouteContext()
    const yahooThreadForDelete = deleteContext.mailService
      .listThreads()
      .find((thread) => thread.accountId === 'acct-yahoo')
    const deleteResponse = await request(deleteContext.app)
      .post('/api/mail/actions/delete')
      .set('Origin', 'http://localhost:5173')
      .send({
        threadId: yahooThreadForDelete?.id,
      })

    expect(readResponse.status).toBe(200)
    expect(archiveResponse.status).toBe(200)
    expect(deleteResponse.status).toBe(200)
    expect(readContext.providers.gmail.markThreadRead).toHaveBeenCalledTimes(1)
    expect(archiveContext.providers.yahoo.archiveThread).toHaveBeenCalledTimes(1)
    expect(deleteContext.providers.yahoo.deleteThread).toHaveBeenCalledTimes(1)
  })

  it('downloads an attachment on demand', async () => {
    const { app } = createMailRouteContext()

    const response = await request(app).get('/api/mail/attachments/attachment-1')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('application/pdf')
    expect(Buffer.from(response.body).toString('utf8')).toBe('pdf-body')
  })

  it('rejects cross-origin compose requests before sending mail', async () => {
    const { app, providers } = createMailRouteContext()

    const response = await request(app)
      .post('/api/mail/compose')
      .set('Origin', 'https://evil.example')
      .send({
        accountId: 'acct-yahoo',
        to: ['friend@example.com'],
        cc: [],
        bcc: [],
        subject: 'Compose',
        bodyText: 'Compose body',
        bodyHtml: '<p>Compose body</p>',
      })

    expect(response.status).toBe(403)
    expect(providers.yahoo.sendCompose).not.toHaveBeenCalled()
  })

  it('rejects oversized attachment uploads before provider send', async () => {
    const { app, providers } = createMailRouteContext()

    const response = await request(app)
      .post('/api/mail/compose')
      .set('Origin', 'http://localhost:5173')
      .field('accountId', 'acct-yahoo')
      .field('to', JSON.stringify(['friend@example.com']))
      .field('cc', JSON.stringify([]))
      .field('bcc', JSON.stringify([]))
      .field('subject', 'Compose')
      .field('bodyText', 'Compose body')
      .field('bodyHtml', '<p>Compose body</p>')
      .attach(
        'attachments',
        Buffer.alloc(5 * 1024 * 1024 + 1, 'a'),
        'too-large.txt',
      )

    expect(response.status).toBe(413)
    expect(providers.yahoo.sendCompose).not.toHaveBeenCalled()
  })
})
