import { google, type gmail_v1 } from 'googleapis'

import type { StoredAccount } from '../../db/repositories/account-repository.js'
import type { ProviderMessageSnapshot } from '../../domain/threading.js'
import { buildGmailRawMessage } from './gmail-mime.js'

import type {
  DownloadedAttachment,
  OutboundMessageInput,
  OAuthStartResult,
  ProviderSyncResult,
  ThreadActionInput,
} from '../provider-types.js'

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
]

function isMissingOAuthValue(value: string | undefined) {
  const normalized = value?.trim()

  return !normalized || normalized.startsWith('your-google-')
}

function decodeBase64Url(value: string | null | undefined) {
  if (!value) {
    return ''
  }

  return Buffer.from(value, 'base64url').toString('utf8')
}

function getHeaderValue(
  headers: gmail_v1.Schema$MessagePartHeader[] | null | undefined,
  name: string,
) {
  return (
    headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase())
      ?.value ?? null
  )
}

function collectMessageParts(
  part: gmail_v1.Schema$MessagePart | null | undefined,
): gmail_v1.Schema$MessagePart[] {
  if (!part) {
    return []
  }

  return [part, ...(part.parts ?? []).flatMap((child) => collectMessageParts(child))]
}

function parseAddressList(value: string | null) {
  if (!value) {
    return []
  }

  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function findBodyContent(
  payload: gmail_v1.Schema$MessagePart | null | undefined,
  mimeType: 'text/plain' | 'text/html',
) {
  const parts = collectMessageParts(payload)
  const matchingPart = parts.find(
    (part) => part.mimeType === mimeType && part.body?.data,
  )

  return decodeBase64Url(matchingPart?.body?.data)
}

function buildAttachments(
  message: gmail_v1.Schema$Message,
  payload: gmail_v1.Schema$MessagePart | null | undefined,
) {
  return collectMessageParts(payload)
    .filter((part) => (part.filename ?? '').length > 0 && !!part.body?.attachmentId)
    .map((part) => ({
      id: `${message.id}:${part.body?.attachmentId}`,
      fileName: part.filename ?? 'attachment',
      mimeType: part.mimeType ?? 'application/octet-stream',
      size: part.body?.size ?? 0,
      providerRef: `${message.id}:${part.body?.attachmentId}`,
    }))
}

export function mapGmailMessageToSnapshot(
  message: gmail_v1.Schema$Message,
  accountAddress?: string,
): ProviderMessageSnapshot {
  const headers = message.payload?.headers
  const from = getHeaderValue(headers, 'From') ?? ''
  const subject = getHeaderValue(headers, 'Subject') ?? '(no subject)'
  const messageIdHeader = getHeaderValue(headers, 'Message-ID')
  const inReplyTo = getHeaderValue(headers, 'In-Reply-To')
  const referencesHeader = getHeaderValue(headers, 'References')
  const references =
    referencesHeader?.split(/\s+/).filter((value) => value.length > 0) ?? []
  const sentAt = message.internalDate
    ? new Date(Number(message.internalDate)).toISOString()
    : new Date().toISOString()

  return {
    providerMessageId: message.id ?? '',
    providerThreadId: message.threadId ?? undefined,
    subject,
    snippet: message.snippet ?? '',
    from,
    to: parseAddressList(getHeaderValue(headers, 'To')),
    cc: parseAddressList(getHeaderValue(headers, 'Cc')),
    bcc: parseAddressList(getHeaderValue(headers, 'Bcc')),
    bodyText: findBodyContent(message.payload, 'text/plain'),
    bodyHtml: findBodyContent(message.payload, 'text/html'),
    sentAt,
    isRead: !(message.labelIds ?? []).includes('UNREAD'),
    direction:
      accountAddress && from.toLowerCase().includes(accountAddress.toLowerCase())
        ? 'outgoing'
        : 'incoming',
    messageIdHeader,
    inReplyTo,
    references,
    attachments: buildAttachments(message, message.payload),
  }
}

interface OAuthClientLike {
  generateAuthUrl(input: {
    access_type: 'offline'
    prompt: string
    scope: string[]
    state: string
  }): string
  getToken(code: string): Promise<{ tokens: Record<string, unknown> }>
  setCredentials(tokens: Record<string, unknown>): void
  revokeCredentials?(): Promise<void>
}

interface GmailApiLike {
  users: {
    getProfile(input: { userId: 'me' }): Promise<{
      data: { emailAddress?: string | null }
    }>
    threads: {
      list(input: {
        userId: 'me'
        maxResults: number
        q?: string
      }): Promise<{ data: { threads?: Array<{ id?: string | null }> } }>
      get(input: {
        userId: 'me'
        id: string
        format: 'full'
      }): Promise<{ data: { messages?: gmail_v1.Schema$Message[] } }>
      modify(input: {
        userId: 'me'
        id: string
        requestBody: {
          addLabelIds?: string[]
          removeLabelIds?: string[]
        }
      }): Promise<unknown>
      trash(input: { userId: 'me'; id: string }): Promise<unknown>
    }
    messages: {
      send(input: {
        userId: 'me'
        requestBody: {
          raw: string
          threadId?: string
        }
      }): Promise<unknown>
      attachments: {
        get(input: {
          userId: 'me'
          messageId: string
          id: string
        }): Promise<{
          data: {
            data?: string | null
            size?: number | null
          }
        }>
      }
    }
  }
}

export class GmailProvider {
  private readonly options: {
    clientId?: string
    clientSecret?: string
    redirectUri: string
    createOAuthClient?: () => OAuthClientLike
    createGmailClient?: (auth: OAuthClientLike) => GmailApiLike
    now?: () => Date
  }

  constructor(
    options: {
      clientId?: string
      clientSecret?: string
      redirectUri: string
      createOAuthClient?: () => OAuthClientLike
      createGmailClient?: (auth: OAuthClientLike) => GmailApiLike
      now?: () => Date
    },
  ) {
    this.options = options
  }

  private assertOAuthConfiguration() {
    const missingKeys: string[] = []

    if (isMissingOAuthValue(this.options.clientId)) {
      missingKeys.push('GOOGLE_CLIENT_ID')
    }

    if (isMissingOAuthValue(this.options.clientSecret)) {
      missingKeys.push('GOOGLE_CLIENT_SECRET')
    }

    if (missingKeys.length > 0) {
      throw new Error(
        `Missing Gmail OAuth configuration: set ${missingKeys.join(
          ' and ',
        )} in .env and restart the API server.`,
      )
    }
  }

  private createOAuthClient() {
    this.assertOAuthConfiguration()

    if (this.options.createOAuthClient) {
      return this.options.createOAuthClient()
    }

    const client = new google.auth.OAuth2(
      this.options.clientId,
      this.options.clientSecret,
      this.options.redirectUri,
    )

    return client as unknown as OAuthClientLike
  }

  private createGmailClient(auth: OAuthClientLike) {
    if (this.options.createGmailClient) {
      return this.options.createGmailClient(auth)
    }

    return google.gmail({
      version: 'v1',
      auth: auth as never,
    }) as unknown as GmailApiLike
  }

  private createAuthorizedClient(account: StoredAccount) {
    const auth = this.createOAuthClient()

    auth.setCredentials(account.credentials)

    return {
      auth,
      gmail: this.createGmailClient(auth),
    }
  }

  async startOAuth(input: {
    redirectUri: string
    state: string
  }): Promise<OAuthStartResult> {
    const auth = this.createOAuthClient()

    return {
      authorizationUrl: auth.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent select_account',
        scope: GMAIL_SCOPES,
        state: input.state,
      }),
      state: input.state,
    }
  }

  async completeOAuth(input: {
    code: string
    redirectUri: string
  }) {
    const auth = this.createOAuthClient()
    const tokenResponse = await auth.getToken(input.code)

    auth.setCredentials(tokenResponse.tokens)

    const gmail = this.createGmailClient(auth)
    const profile = await gmail.users.getProfile({ userId: 'me' })
    const address = profile.data.emailAddress ?? ''

    return {
      address,
      displayName: address,
      credentials: tokenResponse.tokens,
    }
  }

  async syncInbox(account: StoredAccount): Promise<ProviderSyncResult> {
    const { gmail } = this.createAuthorizedClient(account)
    const threadList = await gmail.users.threads.list({
      userId: 'me',
      maxResults: 50,
      q: 'in:inbox',
    })
    const threadIds =
      threadList.data.threads
        ?.map((thread) => thread.id)
        .filter((threadId): threadId is string => !!threadId) ?? []
    const messages = (
      await Promise.all(
        threadIds.map(async (threadId) => {
          const thread = await gmail.users.threads.get({
            userId: 'me',
            id: threadId,
            format: 'full',
          })

          return (
            thread.data.messages?.map((message) =>
              mapGmailMessageToSnapshot(message, account.address),
            ) ?? []
          )
        }),
      )
    ).flat()

    return {
      messages,
      syncedAt: (this.options.now ?? (() => new Date()))().toISOString(),
    }
  }

  async sendCompose(account: StoredAccount, input: OutboundMessageInput) {
    const { gmail } = this.createAuthorizedClient(account)
    const raw = await buildGmailRawMessage(input)

    await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw,
      },
    })
  }

  async sendReply(account: StoredAccount, input: OutboundMessageInput) {
    const { gmail } = this.createAuthorizedClient(account)
    const raw = await buildGmailRawMessage(input)

    await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw,
        threadId: input.providerThreadId,
      },
    })
  }

  async markThreadRead(account: StoredAccount, input: ThreadActionInput) {
    if (!input.providerThreadId) {
      throw new Error('Missing Gmail provider thread id for mark-as-read')
    }

    const { gmail } = this.createAuthorizedClient(account)

    await gmail.users.threads.modify({
      userId: 'me',
      id: input.providerThreadId,
      requestBody: {
        removeLabelIds: ['UNREAD'],
      },
    })
  }

  async archiveThread(account: StoredAccount, input: ThreadActionInput) {
    if (!input.providerThreadId) {
      throw new Error('Missing Gmail provider thread id for archive')
    }

    const { gmail } = this.createAuthorizedClient(account)

    await gmail.users.threads.modify({
      userId: 'me',
      id: input.providerThreadId,
      requestBody: {
        removeLabelIds: ['INBOX'],
      },
    })
  }

  async deleteThread(account: StoredAccount, input: ThreadActionInput) {
    if (!input.providerThreadId) {
      throw new Error('Missing Gmail provider thread id for delete')
    }

    const { gmail } = this.createAuthorizedClient(account)

    await gmail.users.threads.trash({
      userId: 'me',
      id: input.providerThreadId,
    })
  }

  async downloadAttachment(
    account: StoredAccount,
    providerRef: string,
  ): Promise<DownloadedAttachment> {
    const [messageId, attachmentId] = providerRef.split(':')

    if (!messageId || !attachmentId) {
      throw new Error('Invalid Gmail attachment reference')
    }

    const { gmail } = this.createAuthorizedClient(account)
    const attachment = await gmail.users.messages.attachments.get({
      userId: 'me',
      messageId,
      id: attachmentId,
    })

    return {
      fileName: 'attachment',
      mimeType: 'application/octet-stream',
      content: Buffer.from(attachment.data.data ?? '', 'base64url'),
    }
  }

  async disconnect(account: StoredAccount) {
    const auth = this.createOAuthClient()

    auth.setCredentials(account.credentials)

    if (auth.revokeCredentials) {
      await auth.revokeCredentials()
    }
  }
}
