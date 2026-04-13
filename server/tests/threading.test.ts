import { describe, expect, it } from 'vitest'

import { buildAccountScopedThreads } from '../domain/threading.js'

describe('buildAccountScopedThreads', () => {
  it('groups yahoo messages into one account-scoped thread using references', () => {
    const threads = buildAccountScopedThreads({
      accountId: 'acct-yahoo',
      accountAddress: 'me@yahoo.com',
      provider: 'yahoo',
      messages: [
        {
          providerMessageId: 'msg-1',
          subject: 'Project update',
          snippet: 'Root message',
          from: 'alice@example.com',
          to: ['me@yahoo.com'],
          cc: [],
          bcc: [],
          bodyText: 'Root message',
          bodyHtml: '<p>Root message</p>',
          sentAt: '2026-04-08T08:00:00.000Z',
          isRead: true,
          direction: 'incoming',
          messageIdHeader: '<root@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [],
        },
        {
          providerMessageId: 'msg-2',
          subject: 'Re: Project update',
          snippet: 'First reply',
          from: 'me@yahoo.com',
          to: ['alice@example.com'],
          cc: [],
          bcc: [],
          bodyText: 'First reply',
          bodyHtml: '<p>First reply</p>',
          sentAt: '2026-04-08T09:00:00.000Z',
          isRead: true,
          direction: 'outgoing',
          messageIdHeader: '<reply-1@example.com>',
          inReplyTo: '<root@example.com>',
          references: ['<root@example.com>'],
          attachments: [],
        },
        {
          providerMessageId: 'msg-3',
          subject: 'Re: Project update',
          snippet: 'Second reply',
          from: 'alice@example.com',
          to: ['me@yahoo.com'],
          cc: [],
          bcc: [],
          bodyText: 'Second reply',
          bodyHtml: '<p>Second reply</p>',
          sentAt: '2026-04-08T10:00:00.000Z',
          isRead: false,
          direction: 'incoming',
          messageIdHeader: '<reply-2@example.com>',
          inReplyTo: '<reply-1@example.com>',
          references: ['<root@example.com>', '<reply-1@example.com>'],
          attachments: [],
        },
      ],
    })

    expect(threads).toHaveLength(1)
    expect(threads[0].thread.accountId).toBe('acct-yahoo')
    expect(threads[0].thread.unreadCount).toBe(1)
    expect(threads[0].messages.map((message) => message.providerMessageId)).toEqual([
      'msg-1',
      'msg-2',
      'msg-3',
    ])
  })

  it('keeps same subject in different accounts as separate unified rows', () => {
    const firstAccountThreads = buildAccountScopedThreads({
      accountId: 'acct-one',
      accountAddress: 'one@gmail.com',
      provider: 'gmail',
      messages: [
        {
          providerMessageId: 'gmail-msg-1',
          providerThreadId: 'gmail-thread-1',
          subject: 'Invoice',
          snippet: 'Invoice body',
          from: 'billing@example.com',
          to: ['one@gmail.com'],
          cc: [],
          bcc: [],
          bodyText: 'Invoice body',
          bodyHtml: '<p>Invoice body</p>',
          sentAt: '2026-04-08T10:00:00.000Z',
          isRead: false,
          direction: 'incoming',
          messageIdHeader: '<invoice@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [],
        },
      ],
    })

    const secondAccountThreads = buildAccountScopedThreads({
      accountId: 'acct-two',
      accountAddress: 'two@yahoo.com',
      provider: 'yahoo',
      messages: [
        {
          providerMessageId: 'yahoo-msg-1',
          subject: 'Invoice',
          snippet: 'Invoice body',
          from: 'billing@example.com',
          to: ['two@yahoo.com'],
          cc: [],
          bcc: [],
          bodyText: 'Invoice body',
          bodyHtml: '<p>Invoice body</p>',
          sentAt: '2026-04-08T10:00:00.000Z',
          isRead: false,
          direction: 'incoming',
          messageIdHeader: '<invoice@example.com>',
          inReplyTo: null,
          references: [],
          attachments: [],
        },
      ],
    })

    expect(firstAccountThreads).toHaveLength(1)
    expect(secondAccountThreads).toHaveLength(1)
    expect(firstAccountThreads[0].thread.id).not.toBe(secondAccountThreads[0].thread.id)
  })
})
