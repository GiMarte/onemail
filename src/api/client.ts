import type {
  ConnectedAccountSummary,
  ThreadDetail,
  ThreadSummary,
} from '../../shared/mail.ts'

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.status = status
  }
}

async function readErrorMessage(response: Response) {
  try {
    const payload = (await response.json()) as { error?: string }

    return payload.error ?? `Request failed with status ${response.status}`
  } catch {
    return `Request failed with status ${response.status}`
  }
}

async function requestJson<T>(input: string, init?: RequestInit) {
  const response = await fetch(input, init)

  if (!response.ok) {
    throw new ApiError(await readErrorMessage(response), response.status)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

function buildMailPayloadFormData(input: {
  accountId?: string
  threadId?: string
  to?: string[]
  cc?: string[]
  bcc?: string[]
  subject?: string
  bodyText: string
  bodyHtml: string
  attachments: File[]
}) {
  const formData = new FormData()

  if (input.accountId) {
    formData.set('accountId', input.accountId)
  }

  if (input.threadId) {
    formData.set('threadId', input.threadId)
  }

  if (input.to) {
    formData.set('to', JSON.stringify(input.to))
  }

  if (input.cc) {
    formData.set('cc', JSON.stringify(input.cc))
  }

  if (input.bcc) {
    formData.set('bcc', JSON.stringify(input.bcc))
  }

  if (input.subject) {
    formData.set('subject', input.subject)
  }

  formData.set('bodyText', input.bodyText)
  formData.set('bodyHtml', input.bodyHtml)

  for (const attachment of input.attachments) {
    formData.append('attachments', attachment)
  }

  return formData
}

export const apiClient = {
  async fetchAccounts() {
    const payload = await requestJson<{ accounts: ConnectedAccountSummary[] }>(
      '/api/accounts',
    )

    return payload.accounts
  },

  async startGmailConnect() {
    const payload = await requestJson<{ authorizationUrl: string }>(
      '/api/accounts/gmail/start',
      {
        method: 'POST',
      },
    )

    return payload.authorizationUrl
  },

  async startYahooConnect() {
    const payload = await requestJson<{ authorizationUrl: string }>(
      '/api/accounts/yahoo/start',
      {
        method: 'POST',
      },
    )

    return payload.authorizationUrl
  },

  async connectYahoo(input: { address: string; appPassword: string }) {
    const payload = await requestJson<{ account: ConnectedAccountSummary }>(
      '/api/accounts/yahoo',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      },
    )

    return payload.account
  },

  async disconnectAccount(accountId: string) {
    await requestJson<void>(`/api/accounts/${accountId}`, {
      method: 'DELETE',
    })
  },

  async fetchThreads() {
    const payload = await requestJson<{ threads: ThreadSummary[] }>(
      '/api/mail/threads',
    )

    return payload.threads
  },

  async fetchThread(threadId: string) {
    return requestJson<ThreadDetail>(`/api/mail/threads/${threadId}`)
  },

  async refreshMail() {
    return requestJson<{ accountsSynced: number; threadCount: number }>(
      '/api/mail/refresh',
      {
        method: 'POST',
      },
    )
  },

  async sendCompose(input: {
    accountId: string
    to: string[]
    cc: string[]
    bcc: string[]
    subject: string
    bodyText: string
    bodyHtml: string
    attachments: File[]
  }) {
    if (input.attachments.length > 0) {
      return requestJson<{ ok: boolean }>('/api/mail/compose', {
        method: 'POST',
        body: buildMailPayloadFormData(input),
      })
    }

    return requestJson<{ ok: boolean }>('/api/mail/compose', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    })
  },

  async sendReply(input: {
    threadId: string
    bodyText: string
    bodyHtml: string
    attachments: File[]
  }) {
    if (input.attachments.length > 0) {
      return requestJson<{ ok: boolean }>('/api/mail/reply', {
        method: 'POST',
        body: buildMailPayloadFormData(input),
      })
    }

    return requestJson<{ ok: boolean }>('/api/mail/reply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    })
  },

  async markThreadRead(threadId: string) {
    return requestJson<{ ok: boolean }>('/api/mail/actions/read', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ threadId }),
    })
  },

  async archiveThread(threadId: string) {
    return requestJson<{ ok: boolean }>('/api/mail/actions/archive', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ threadId }),
    })
  },

  async deleteThread(threadId: string) {
    return requestJson<{ ok: boolean }>('/api/mail/actions/delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ threadId }),
    })
  },

  async downloadAttachment(attachmentId: string) {
    const response = await fetch(`/api/mail/attachments/${attachmentId}`)

    if (!response.ok) {
      throw new ApiError(await readErrorMessage(response), response.status)
    }

    return {
      blob: await response.blob(),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
    }
  },
}
