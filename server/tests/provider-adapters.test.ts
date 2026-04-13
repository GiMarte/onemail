import { Buffer } from 'node:buffer'

import { describe, expect, it, vi } from 'vitest'

import { buildGmailRawMessage } from '../providers/gmail/gmail-mime.js'
import {
  GmailProvider,
  mapGmailMessageToSnapshot,
} from '../providers/gmail/gmail-provider.js'
import {
  mapYahooMessageToSnapshot,
  YahooProvider,
} from '../providers/yahoo/yahoo-provider.js'

function encodeBase64Url(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url')
}

describe('provider adapters', () => {
  it('starts gmail oauth with account chooser prompt', async () => {
    const generateAuthUrl = vi
      .fn()
      .mockReturnValue('https://accounts.google.com/o/oauth2/v2/auth')
    const provider = new GmailProvider({
      clientId: 'client-id',
      clientSecret: 'client-secret',
      redirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
      createOAuthClient: () =>
        ({
          generateAuthUrl,
          getToken: vi.fn(),
          setCredentials: vi.fn(),
        }) as never,
    })

    await provider.startOAuth({
      redirectUri: 'http://localhost:4310/api/accounts/gmail/callback',
      state: 'state-1',
    })

    expect(generateAuthUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: 'consent select_account',
        state: 'state-1',
      }),
    )
  })

  it('maps gmail payloads into the shared message model', () => {
    const snapshot = mapGmailMessageToSnapshot({
      id: 'gmail-message-1',
      threadId: 'gmail-thread-1',
      snippet: 'Plain body',
      internalDate: '1770000000000',
      labelIds: ['INBOX', 'UNREAD'],
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'From', value: 'Alice <alice@example.com>' },
          { name: 'To', value: 'Me <me@gmail.com>' },
          { name: 'Subject', value: 'Status update' },
          { name: 'Message-ID', value: '<gmail-message-1@example.com>' },
        ],
        parts: [
          {
            mimeType: 'text/plain',
            body: {
              data: encodeBase64Url('Plain body'),
            },
          },
          {
            mimeType: 'text/html',
            body: {
              data: encodeBase64Url('<p>Plain body</p>'),
            },
          },
          {
            filename: 'brief.pdf',
            mimeType: 'application/pdf',
            body: {
              attachmentId: 'gmail-attachment-1',
              size: 42,
            },
          },
        ],
      },
    })

    expect(snapshot.providerMessageId).toBe('gmail-message-1')
    expect(snapshot.providerThreadId).toBe('gmail-thread-1')
    expect(snapshot.subject).toBe('Status update')
    expect(snapshot.isRead).toBe(false)
    expect(snapshot.attachments[0]).toEqual({
      id: 'gmail-message-1:gmail-attachment-1',
      fileName: 'brief.pdf',
      mimeType: 'application/pdf',
      size: 42,
      providerRef: 'gmail-message-1:gmail-attachment-1',
    })
  })

  it('maps yahoo parsed messages into the shared message model', () => {
    const snapshot = mapYahooMessageToSnapshot({
      uid: 77,
      envelope: {
        subject: 'Agenda',
        from: [{ address: 'boss@example.com', name: 'Boss' }],
        to: [{ address: 'me@yahoo.com', name: 'Me' }],
        cc: null,
        bcc: null,
        date: new Date('2026-04-08T10:00:00.000Z'),
        messageId: '<agenda@example.com>',
        inReplyTo: '<seed@example.com>',
      },
      flags: new Set(),
      parsedMail: {
        text: 'Agenda body',
        html: '<p>Agenda body</p>',
        references: ['<seed@example.com>'],
        attachments: [
          {
            filename: 'agenda.txt',
            contentType: 'text/plain',
            size: 10,
            checksum: 'checksum-1',
          },
        ],
      },
    })

    expect(snapshot.providerMessageId).toBe('77')
    expect(snapshot.subject).toBe('Agenda')
    expect(snapshot.references).toEqual(['<seed@example.com>'])
    expect(snapshot.attachments[0].providerRef).toBe('77:checksum-1')
  })

  it('starts yahoo oauth with restricted mail scopes', async () => {
    const provider = new YahooProvider({
      clientId: 'yahoo-client-id',
      clientSecret: 'yahoo-client-secret',
      redirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    })

    const result = await provider.startOAuth({
      redirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
      state: 'yahoo-state-1',
    })

    expect(result.authorizationUrl).toContain(
      'https://api.login.yahoo.com/oauth2/request_auth',
    )
    expect(result.authorizationUrl).toContain('scope=openid+email+profile+mail-r+mail-w')
    expect(result.authorizationUrl).toContain('state=yahoo-state-1')
  })

  it('completes yahoo oauth from token exchange plus userinfo', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: 'yahoo-access-token',
            refresh_token: 'yahoo-refresh-token',
            expires_in: 3600,
            token_type: 'bearer',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            email: 'owner@yahoo.com',
            name: 'Yahoo Owner',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
    const provider = new YahooProvider({
      clientId: 'yahoo-client-id',
      clientSecret: 'yahoo-client-secret',
      redirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
      createImapClient: () =>
        ({
          connect: vi.fn().mockResolvedValue(undefined),
          logout: vi.fn().mockResolvedValue(undefined),
          getMailboxLock: vi.fn(),
          fetch: vi.fn(),
          messageFlagsAdd: vi.fn(),
          mailboxCreate: vi.fn(),
          messageMove: vi.fn(),
          messageDelete: vi.fn(),
        }) as never,
      fetchImpl,
    })

    const account = await provider.completeOAuth({
      code: 'auth-code',
      redirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
    })

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(account.address).toBe('owner@yahoo.com')
    expect(account.displayName).toBe('Yahoo Owner')
    expect(account.credentials).toEqual(
      expect.objectContaining({
        refreshToken: 'yahoo-refresh-token',
      }),
    )
  })

  it('builds a reply mime message with attachments for gmail send', async () => {
    const raw = await buildGmailRawMessage({
      from: 'me@gmail.com',
      to: ['you@example.com'],
      cc: [],
      bcc: [],
      subject: 'Re: Status update',
      bodyText: 'Thanks',
      bodyHtml: '<p>Thanks</p>',
      inReplyTo: '<gmail-message-1@example.com>',
      references: ['<gmail-message-1@example.com>'],
      attachments: [
        {
          fileName: 'note.txt',
          mimeType: 'text/plain',
          content: Buffer.from('attachment body', 'utf8'),
        },
      ],
    })

    const mime = Buffer.from(raw, 'base64url').toString('utf8')

    expect(mime).toContain('Subject: Re: Status update')
    expect(mime).toContain('In-Reply-To: <gmail-message-1@example.com>')
    expect(mime).toContain('References: <gmail-message-1@example.com>')
    expect(mime).toContain('filename=note.txt')
  })

  it('sends yahoo compose payloads through smtp transport contract', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'smtp-message-1' })
    const close = vi.fn()
    const transportFactory = vi.fn().mockReturnValue({
      sendMail,
      close,
    })
    const provider = new YahooProvider({
      createTransport: transportFactory,
    })

    await provider.sendCompose(
      {
        id: 'yahoo:me@yahoo.com',
        provider: 'yahoo',
        address: 'me@yahoo.com',
        displayName: 'Me Yahoo',
        status: 'connected',
        authType: 'app_password',
        credentials: {
          appPassword: 'top-secret',
        },
        lastSyncAt: null,
      },
      {
        from: 'me@yahoo.com',
        to: ['friend@example.com'],
        cc: [],
        bcc: [],
        subject: 'Hello',
        bodyText: 'Hi there',
        bodyHtml: '<p>Hi there</p>',
        attachments: [
          {
            fileName: 'brief.txt',
            mimeType: 'text/plain',
            content: Buffer.from('brief', 'utf8'),
          },
        ],
      },
    )

    expect(transportFactory).toHaveBeenCalledWith({
      auth: {
        pass: 'top-secret',
        user: 'me@yahoo.com',
      },
      host: 'smtp.mail.yahoo.com',
      port: 465,
      secure: true,
    })
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'me@yahoo.com',
        subject: 'Hello',
        to: ['friend@example.com'],
      }),
    )
  })

  it('uses oauth bearer auth for yahoo smtp when the account is oauth-connected', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'smtp-message-2' })
    const close = vi.fn()
    const transportFactory = vi.fn().mockReturnValue({
      sendMail,
      close,
    })
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'fresh-access-token',
          expires_in: 3600,
          token_type: 'bearer',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    )
    const provider = new YahooProvider({
      clientId: 'yahoo-client-id',
      clientSecret: 'yahoo-client-secret',
      redirectUri: 'http://localhost:4310/api/accounts/yahoo/callback',
      createTransport: transportFactory,
      fetchImpl,
    })

    await provider.sendCompose(
      {
        id: 'yahoo:oauth@yahoo.com',
        provider: 'yahoo',
        address: 'oauth@yahoo.com',
        displayName: 'OAuth Yahoo',
        status: 'connected',
        authType: 'oauth',
        credentials: {
          refreshToken: 'yahoo-refresh-token',
        },
        lastSyncAt: null,
      },
      {
        from: 'oauth@yahoo.com',
        to: ['friend@example.com'],
        cc: [],
        bcc: [],
        subject: 'OAuth Hello',
        bodyText: 'Hi there',
        bodyHtml: '<p>Hi there</p>',
        attachments: [],
      },
    )

    expect(transportFactory).toHaveBeenCalledWith({
      auth: {
        accessToken: 'fresh-access-token',
        type: 'OAuth2',
        user: 'oauth@yahoo.com',
      },
      host: 'smtp.mail.yahoo.com',
      port: 465,
      secure: true,
    })
  })

  it('downloads yahoo attachment content from the source message', async () => {
    const connect = vi.fn().mockResolvedValue(undefined)
    const logout = vi.fn().mockResolvedValue(undefined)
    const release = vi.fn()
    const getMailboxLock = vi.fn().mockResolvedValue({ release })
    const fetch = vi.fn().mockReturnValue(
      (async function* () {
        yield {
          uid: 77,
          source: Buffer.from('raw source', 'utf8'),
        }
      })(),
    )
    const provider = new YahooProvider({
      createImapClient: () =>
        ({
          connect,
          logout,
          getMailboxLock,
          fetch,
          messageFlagsAdd: vi.fn(),
          mailboxCreate: vi.fn(),
          messageMove: vi.fn(),
          messageDelete: vi.fn(),
        }) as never,
      parseMail: vi.fn().mockResolvedValue({
        attachments: [
          {
            checksum: 'checksum-1',
            filename: 'agenda.txt',
            contentType: 'text/plain',
            content: Buffer.from('agenda body', 'utf8'),
          },
        ],
      }),
    })

    const attachment = await provider.downloadAttachment(
      {
        id: 'yahoo:me@yahoo.com',
        provider: 'yahoo',
        address: 'me@yahoo.com',
        displayName: 'Me Yahoo',
        status: 'connected',
        authType: 'app_password',
        credentials: {
          appPassword: 'top-secret',
        },
        lastSyncAt: null,
      },
      '77:checksum-1',
    )

    expect(getMailboxLock).toHaveBeenCalledWith('INBOX')
    expect(fetch).toHaveBeenCalledWith('77', {
      uid: true,
      source: true,
    })
    expect(attachment.fileName).toBe('agenda.txt')
    expect(attachment.mimeType).toBe('text/plain')
    expect(attachment.content.toString('utf8')).toBe('agenda body')
    expect(release).toHaveBeenCalled()
    expect(logout).toHaveBeenCalled()
  })
})
