// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import App from '../App'

const accountsPayload = {
  accounts: [
    {
      id: 'acct-gmail',
      provider: 'gmail',
      address: 'gmail@example.com',
      displayName: 'Gmail',
      status: 'connected',
      lastSyncAt: '2026-04-08T09:05:00.000Z',
    },
    {
      id: 'acct-yahoo',
      provider: 'yahoo',
      address: 'yahoo@example.com',
      displayName: 'Yahoo',
      status: 'connected',
      lastSyncAt: '2026-04-08T10:05:00.000Z',
    },
  ],
}

const threadsPayload = {
  threads: [
    {
      id: 'thread-yahoo',
      accountId: 'acct-yahoo',
      accountAddress: 'yahoo@example.com',
      provider: 'yahoo',
      subject: 'Second thread',
      snippet: 'Newer yahoo thread',
      participants: ['boss@example.com', 'yahoo@example.com'],
      lastMessageAt: '2026-04-08T10:00:00.000Z',
      unreadCount: 1,
    },
    {
      id: 'thread-gmail',
      accountId: 'acct-gmail',
      accountAddress: 'gmail@example.com',
      provider: 'gmail',
      providerThreadId: 'gmail-thread-1',
      subject: 'First thread',
      snippet: 'Older gmail thread',
      participants: ['friend@example.com', 'gmail@example.com'],
      lastMessageAt: '2026-04-08T09:00:00.000Z',
      unreadCount: 0,
    },
  ],
}

const threadDetailPayloads: Record<string, unknown> = {
  'thread-yahoo': {
    thread: threadsPayload.threads[0],
    messages: [
      {
        id: 'message-yahoo',
        threadId: 'thread-yahoo',
        accountId: 'acct-yahoo',
        providerMessageId: '77',
        direction: 'incoming',
        subject: 'Second thread',
        from: 'boss@example.com',
        to: ['yahoo@example.com'],
        cc: [],
        bcc: [],
        messageIdHeader: '<yahoo-message-77@example.com>',
        inReplyTo: null,
        references: [],
        bodyText: 'Newer yahoo thread',
        bodyHtml: '<p>Newer yahoo thread</p>',
        sentAt: '2026-04-08T10:00:00.000Z',
        isRead: false,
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
  },
  'thread-gmail': {
    thread: threadsPayload.threads[1],
    messages: [
      {
        id: 'message-gmail',
        threadId: 'thread-gmail',
        accountId: 'acct-gmail',
        providerMessageId: 'gmail-message-1',
        direction: 'incoming',
        subject: 'First thread',
        from: 'friend@example.com',
        to: ['gmail@example.com'],
        cc: [],
        bcc: [],
        messageIdHeader: '<gmail-message-1@example.com>',
        inReplyTo: null,
        references: [],
        bodyText: 'Older gmail thread',
        bodyHtml: '<p>Older gmail thread</p>',
        sentAt: '2026-04-08T09:00:00.000Z',
        isRead: false,
        attachments: [],
      },
    ],
  },
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  })
}

function installFetchMock(options?: {
  failRefresh?: boolean
  emptyThreads?: boolean
  failMarkRead?: boolean
  failDownload?: boolean
  mutableAccounts?: Array<(typeof accountsPayload.accounts)[number]>
}) {
  const mutableAccounts = options?.mutableAccounts ?? [...accountsPayload.accounts]
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString()
      const method = init?.method ?? 'GET'

      if (method === 'GET' && url === '/api/accounts') {
        return jsonResponse({ accounts: mutableAccounts })
      }

      if (method === 'GET' && url === '/api/mail/threads') {
        return jsonResponse(
          options?.emptyThreads ? { threads: [] } : threadsPayload,
        )
      }

      if (method === 'GET' && url.startsWith('/api/mail/threads/')) {
        const threadId = url.replace('/api/mail/threads/', '')
        return jsonResponse(threadDetailPayloads[threadId])
      }

      if (method === 'POST' && url === '/api/mail/refresh') {
        if (options?.failRefresh) {
          return jsonResponse({ error: 'Refresh failed' }, 500)
        }

        return jsonResponse({ accountsSynced: 2, threadCount: 2 })
      }

      if (method === 'POST' && url === '/api/mail/compose') {
        return jsonResponse({ ok: true })
      }

      if (method === 'POST' && url === '/api/mail/reply') {
        return jsonResponse({ ok: true })
      }

      if (method === 'POST' && url.startsWith('/api/mail/actions/')) {
        if (url === '/api/mail/actions/read' && options?.failMarkRead) {
          return jsonResponse({ error: 'Mark read failed' }, 500)
        }

        return jsonResponse({ ok: true })
      }

      if (method === 'GET' && url.startsWith('/api/mail/attachments/')) {
        if (options?.failDownload) {
          return jsonResponse({ error: 'Attachment download failed' }, 500)
        }

        return new Response('pdf-body', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
          },
        })
      }

      if (method === 'POST' && url === '/api/accounts/gmail/start') {
        return jsonResponse({
          authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        })
      }

      if (method === 'POST' && url === '/api/accounts/yahoo/start') {
        return jsonResponse({
          authorizationUrl: 'https://api.login.yahoo.com/oauth2/request_auth',
        })
      }

      if (method === 'POST' && url === '/api/accounts/yahoo') {
        return jsonResponse({
          account: accountsPayload.accounts[1],
        }, 201)
      }

      if (method === 'DELETE' && url.startsWith('/api/accounts/')) {
        const accountId = url.replace('/api/accounts/', '')
        const accountIndex = mutableAccounts.findIndex((account) => account.id === accountId)

        if (accountIndex >= 0) {
          mutableAccounts.splice(accountIndex, 1)
        }

        return new Response(null, { status: 204 })
      }

      throw new Error(`Unhandled request: ${method} ${url}`)
    },
  )

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

beforeEach(() => {
  installFetchMock()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('renders unified threads and opens detail only after selecting a thread', async () => {
    render(<App />)

    const secondThreadButton = await screen.findByRole('button', {
      name: /Second thread/i,
    })

    expect(secondThreadButton).toBeInTheDocument()
    expect(secondThreadButton).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.queryByLabelText(/Reply message/i)).not.toBeInTheDocument()

    fireEvent.click(secondThreadButton)

    expect(await screen.findByLabelText(/Reply message/i)).toBeInTheDocument()
    expect(screen.getByText(/Mailbox: yahoo@example.com/i)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Second thread/i }),
    ).not.toBeInTheDocument()
  })

  it('shows the owning mailbox for each thread row', async () => {
    render(<App />)

    expect(await screen.findAllByText('yahoo@example.com')).not.toHaveLength(0)
    expect(screen.getAllByText('gmail@example.com')).not.toHaveLength(0)
  })

  it('opens the account panel for gmail and yahoo connections', async () => {
    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })
    fireEvent.click(screen.getByRole('button', { name: /Accounts/i }))

    expect(screen.getByRole('button', { name: /Connect Gmail/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Connect Yahoo$/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/Yahoo email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/App password/i)).toBeInTheDocument()
  })

  it('submits compose with an explicit sending account', async () => {
    const fetchMock = installFetchMock()

    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })
    fireEvent.click(screen.getByRole('button', { name: /Compose/i }))
    fireEvent.change(screen.getByLabelText(/From account/i), {
      target: { value: 'acct-gmail' },
    })
    fireEvent.change(screen.getByLabelText(/^To$/i), {
      target: { value: 'friend@example.com' },
    })
    fireEvent.change(screen.getByLabelText(/Subject/i), {
      target: { value: 'Hello' },
    })
    fireEvent.change(screen.getByLabelText(/Message/i), {
      target: { value: 'Compose body' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Send message/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/mail/compose',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"accountId":"acct-gmail"'),
        }),
      )
    })
  })

  it('shows cached data plus sync error banner when refresh fails', async () => {
    installFetchMock({ failRefresh: true })

    render(<App />)

    expect(
      await screen.findByRole('button', { name: /Second thread/i }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }))

    expect(await screen.findByText(/Refresh failed/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Second thread/i })).toBeInTheDocument()
  })

  it('renders a gmail-like shell with top search and without the old hero copy', async () => {
    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })

    expect(screen.getByText('OneMail')).toBeInTheDocument()
    expect(
      screen.getByRole('searchbox', { name: /Search mail/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Inbox$/i })).toBeInTheDocument()
    expect(
      screen.queryByText(/OneMail keeps every connected mailbox inside one warm workspace/i),
    ).not.toBeInTheDocument()
  })

  it('renders an editorial empty inbox state with a next-step hint', async () => {
    installFetchMock({ emptyThreads: true })

    render(<App />)

    expect(await screen.findByText(/No synced threads yet/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Connect a mailbox or refresh to start your desk/i),
    ).toBeInTheDocument()
  })

  it('shows compose helper copy about the real sending mailbox', async () => {
    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })
    fireEvent.click(screen.getByRole('button', { name: /Compose/i }))

    expect(
      screen.getByText(/Choose the real mailbox that should send this message/i),
    ).toBeInTheDocument()
  })

  it('disconnects a linked account from the accounts panel', async () => {
    const fetchMock = installFetchMock({
      mutableAccounts: [...accountsPayload.accounts],
    })

    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })
    fireEvent.click(screen.getByRole('button', { name: /Accounts/i }))
    fireEvent.click(screen.getAllByRole('button', { name: /Disconnect/i })[0]!)

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/accounts/acct-gmail', {
        method: 'DELETE',
      })
    })
    await waitFor(() => {
      expect(screen.queryByText('gmail@example.com')).not.toBeInTheDocument()
    })
    expect(await screen.findByText(/Account disconnected/i)).toBeInTheDocument()
  })

  it('filters inbox threads from the top search bar', async () => {
    render(<App />)

    await screen.findByRole('button', { name: /Second thread/i })
    fireEvent.change(screen.getByRole('searchbox', { name: /Search mail/i }), {
      target: { value: 'friend' },
    })

    expect(await screen.findByRole('button', { name: /First thread/i })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Second thread/i }),
    ).not.toBeInTheDocument()
  })

  it('returns to the wide inbox after leaving a selected thread', async () => {
    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: /Second thread/i }))

    expect(
      await screen.findByRole('button', { name: /Back to inbox/i }),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Back to inbox/i }))

    expect(await screen.findByRole('heading', { name: /All mail/i })).toBeInTheDocument()
    expect(screen.queryByLabelText(/Reply message/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Second thread/i })).toBeInTheDocument()
  })

  it('shows an error banner when mark read fails', async () => {
    installFetchMock({ failMarkRead: true })

    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: /Second thread/i }))
    fireEvent.click(await screen.findByRole('button', { name: /Mark read/i }))

    expect(await screen.findByText(/Mark read failed/i)).toBeInTheDocument()
  })

  it('shows an error banner when attachment download fails', async () => {
    installFetchMock({ failDownload: true })

    render(<App />)

    fireEvent.click(await screen.findByRole('button', { name: /Second thread/i }))
    fireEvent.click(await screen.findByRole('button', { name: /brief\.pdf/i }))

    expect(await screen.findByText(/Attachment download failed/i)).toBeInTheDocument()
  })
})
