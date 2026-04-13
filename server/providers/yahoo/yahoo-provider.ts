import { Buffer } from 'node:buffer'

import { ImapFlow, type FetchMessageObject } from 'imapflow'
import { simpleParser } from 'mailparser'
import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer'

import type { StoredAccount } from '../../db/repositories/account-repository.js'
import type { ProviderMessageSnapshot } from '../../domain/threading.js'
import type {
  DownloadedAttachment,
  OAuthStartResult,
  OutboundMessageInput,
  ProviderSyncResult,
  ThreadActionInput,
  YahooProvider as YahooProviderContract,
} from '../provider-types.js'

const YAHOO_IMAP_HOST = 'imap.mail.yahoo.com'
const YAHOO_IMAP_PORT = 993
const YAHOO_SMTP_HOST = 'smtp.mail.yahoo.com'
const YAHOO_SMTP_PORT = 465
const YAHOO_AUTH_URL = 'https://api.login.yahoo.com/oauth2/request_auth'
const YAHOO_TOKEN_URL = 'https://api.login.yahoo.com/oauth2/get_token'
const YAHOO_USERINFO_URL = 'https://api.login.yahoo.com/openid/v1/userinfo'
const YAHOO_OAUTH_SCOPES = ['openid', 'email', 'profile', 'mail-r', 'mail-w']

type EnvelopeAddress = {
  address?: string | null
  name?: string | null
}

interface YahooEnvelopeSnapshot {
  subject?: string | null
  from?: EnvelopeAddress[] | null
  to?: EnvelopeAddress[] | null
  cc?: EnvelopeAddress[] | null
  bcc?: EnvelopeAddress[] | null
  date?: Date | null
  messageId?: string | null
  inReplyTo?: string | null
}

interface YahooAttachmentSnapshot {
  filename?: string | null
  contentType: string
  size: number
  checksum: string
}

interface YahooParsedMailSnapshot {
  text?: string | null
  html?: unknown
  references?: string | string[] | null
  attachments: YahooAttachmentSnapshot[]
}

interface YahooOAuthTokenResponse {
  access_token?: string
  refresh_token?: string
  token_type?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface YahooUserInfoResponse {
  email?: string
  name?: string
  preferred_username?: string
}

type YahooImapAuth =
  | {
      user: string
      pass: string
    }
  | {
      user: string
      accessToken: string
    }

type YahooTransportAuth =
  | {
      user: string
      pass: string
    }
  | {
      type: 'OAuth2'
      user: string
      accessToken: string
    }

function flattenEnvelopeAddresses(addresses: EnvelopeAddress[] | null | undefined) {
  return (
    addresses
      ?.map((entry) => entry.address ?? entry.name)
      .filter((value): value is string => !!value) ?? []
  )
}

function formatEnvelopeAddress(addresses: EnvelopeAddress[] | null | undefined) {
  const first = addresses?.[0]

  if (!first?.address) {
    return ''
  }

  return first.name ? `${first.name} <${first.address}>` : first.address
}

function normalizeReferences(value: YahooParsedMailSnapshot['references']) {
  if (!value) {
    return []
  }

  return Array.isArray(value) ? value : [value]
}

function isMissingOAuthValue(value: string | undefined) {
  const normalized = value?.trim()

  return !normalized || normalized.startsWith('your-yahoo-')
}

function getAppPassword(account: StoredAccount) {
  const appPassword = account.credentials.appPassword

  if (typeof appPassword !== 'string' || appPassword.length === 0) {
    throw new Error('Yahoo account is missing app password credentials')
  }

  return appPassword
}

function getRefreshToken(account: StoredAccount) {
  const refreshToken = account.credentials.refreshToken

  if (typeof refreshToken !== 'string' || refreshToken.length === 0) {
    throw new Error(
      'Yahoo account is missing OAuth refresh token credentials. Reconnect the mailbox.',
    )
  }

  return refreshToken
}

async function readYahooError(response: Response) {
  const fallback = `Yahoo request failed with status ${response.status}`

  try {
    const payload = (await response.json()) as YahooOAuthTokenResponse

    if (payload.error_description) {
      return payload.error_description
    }

    if (payload.error) {
      return payload.error
    }

    return fallback
  } catch {
    return fallback
  }
}

export function mapYahooMessageToSnapshot(input: {
  uid: number
  envelope: YahooEnvelopeSnapshot
  flags: Set<string>
  parsedMail: YahooParsedMailSnapshot
}): ProviderMessageSnapshot {
  return {
    providerMessageId: String(input.uid),
    subject: input.envelope.subject ?? '(no subject)',
    snippet: input.parsedMail.text?.slice(0, 160) ?? '',
    from: formatEnvelopeAddress(input.envelope.from),
    to: flattenEnvelopeAddresses(input.envelope.to ?? null),
    cc: flattenEnvelopeAddresses(input.envelope.cc ?? null),
    bcc: flattenEnvelopeAddresses(input.envelope.bcc ?? null),
    bodyText: input.parsedMail.text ?? '',
    bodyHtml: input.parsedMail.html ? String(input.parsedMail.html) : '',
    sentAt: (input.envelope.date ?? new Date()).toISOString(),
    isRead: input.flags.has('\\Seen'),
    direction: 'incoming',
    messageIdHeader: input.envelope.messageId ?? null,
    inReplyTo: input.envelope.inReplyTo ?? null,
    references: normalizeReferences(input.parsedMail.references),
    attachments: input.parsedMail.attachments.map((attachment) => ({
      id: `${input.uid}:${attachment.checksum}`,
      fileName: attachment.filename ?? 'attachment',
      mimeType: attachment.contentType,
      size: attachment.size,
      providerRef: `${input.uid}:${attachment.checksum}`,
    })),
  }
}

type ImapClientLike = Pick<
  ImapFlow,
  | 'connect'
  | 'logout'
  | 'getMailboxLock'
  | 'fetch'
  | 'messageFlagsAdd'
  | 'mailboxCreate'
  | 'messageMove'
  | 'messageDelete'
>

type SmtpTransportLike = Pick<Transporter, 'sendMail' | 'close'>

export class YahooProvider implements YahooProviderContract {
  private readonly options: {
    clientId?: string
    clientSecret?: string
    redirectUri: string
    fetchImpl?: typeof fetch
    createImapClient?: (config: {
      auth: YahooImapAuth
      host: string
      port: number
      secure: boolean
      verifyOnly?: boolean
    }) => ImapClientLike
    createTransport?: (config: {
      auth: YahooTransportAuth
      host: string
      port: number
      secure: boolean
    }) => SmtpTransportLike
    parseMail?: typeof simpleParser
    now?: () => Date
  }

  constructor(
    options: {
      clientId?: string
      clientSecret?: string
      redirectUri?: string
      fetchImpl?: typeof fetch
      createImapClient?: (config: {
        auth: YahooImapAuth
        host: string
        port: number
        secure: boolean
        verifyOnly?: boolean
      }) => ImapClientLike
      createTransport?: (config: {
        auth: YahooTransportAuth
        host: string
        port: number
        secure: boolean
      }) => SmtpTransportLike
      parseMail?: typeof simpleParser
      now?: () => Date
    } = {},
  ) {
    this.options = {
      ...options,
      redirectUri:
        options.redirectUri ?? 'http://localhost:4310/api/accounts/yahoo/callback',
    }
  }

  private assertOAuthConfiguration() {
    const missingKeys: string[] = []

    if (isMissingOAuthValue(this.options.clientId)) {
      missingKeys.push('YAHOO_CLIENT_ID')
    }

    if (isMissingOAuthValue(this.options.clientSecret)) {
      missingKeys.push('YAHOO_CLIENT_SECRET')
    }

    if (missingKeys.length > 0) {
      throw new Error(
        `Missing Yahoo OAuth configuration: set ${missingKeys.join(
          ' and ',
        )} in .env, ensure Yahoo mail access is approved, and restart the API server.`,
      )
    }
  }

  private getFetch() {
    return this.options.fetchImpl ?? fetch
  }

  private createImapClient(config: {
    auth: YahooImapAuth
    host: string
    port: number
    secure: boolean
    verifyOnly?: boolean
  }) {
    if (this.options.createImapClient) {
      return this.options.createImapClient(config)
    }

    return new ImapFlow(config)
  }

  private createTransport(config: {
    auth: YahooTransportAuth
    host: string
    port: number
    secure: boolean
  }) {
    if (this.options.createTransport) {
      return this.options.createTransport(config)
    }

    return nodemailer.createTransport(config)
  }

  private async exchangeOAuthToken(
    grantType: 'authorization_code' | 'refresh_token',
    value: string,
    redirectUri: string,
  ) {
    this.assertOAuthConfiguration()

    const body = new URLSearchParams()

    body.set('grant_type', grantType)

    if (grantType === 'authorization_code') {
      body.set('code', value)
      body.set('redirect_uri', redirectUri)
    } else {
      body.set('refresh_token', value)
    }

    const response = await this.getFetch()(YAHOO_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(
          `${this.options.clientId}:${this.options.clientSecret}`,
        ).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    })

    if (!response.ok) {
      throw new Error(`Yahoo OAuth failed: ${await readYahooError(response)}`)
    }

    return (await response.json()) as YahooOAuthTokenResponse
  }

  private async fetchUserInfo(accessToken: string) {
    const response = await this.getFetch()(YAHOO_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })

    if (!response.ok) {
      throw new Error(`Yahoo user info failed: ${await readYahooError(response)}`)
    }

    return (await response.json()) as YahooUserInfoResponse
  }

  private buildStoredOauthCredentials(input: {
    accessToken: string
    refreshToken: string
    tokenType?: string
    expiresIn?: number
  }) {
    return {
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
      tokenType: input.tokenType ?? 'bearer',
      expiresAt: new Date(
        (this.options.now ?? (() => new Date()))().getTime() +
          (input.expiresIn ?? 3600) * 1000,
      ).toISOString(),
    }
  }

  private async verifyOAuthMailboxAccess(address: string, accessToken: string) {
    const client = this.createImapClient({
      host: YAHOO_IMAP_HOST,
      port: YAHOO_IMAP_PORT,
      secure: true,
      verifyOnly: true,
      auth: {
        user: address,
        accessToken,
      },
    })

    await client.connect()
    await client.logout()
  }

  private async resolveImapAuth(account: StoredAccount): Promise<YahooImapAuth> {
    if (account.authType === 'oauth') {
      return {
        user: account.address,
        accessToken: await this.refreshAccessToken(account),
      }
    }

    return {
      user: account.address,
      pass: getAppPassword(account),
    }
  }

  private async resolveTransportAuth(
    account: StoredAccount,
  ): Promise<YahooTransportAuth> {
    if (account.authType === 'oauth') {
      return {
        type: 'OAuth2',
        user: account.address,
        accessToken: await this.refreshAccessToken(account),
      }
    }

    return {
      user: account.address,
      pass: getAppPassword(account),
    }
  }

  private async getImapConfig(account: StoredAccount, verifyOnly = false) {
    return {
      host: YAHOO_IMAP_HOST,
      port: YAHOO_IMAP_PORT,
      secure: true,
      auth: await this.resolveImapAuth(account),
      verifyOnly,
    }
  }

  private async getTransportConfig(account: StoredAccount) {
    return {
      host: YAHOO_SMTP_HOST,
      port: YAHOO_SMTP_PORT,
      secure: true,
      auth: await this.resolveTransportAuth(account),
    }
  }

  private buildSendMailOptions(input: OutboundMessageInput): SendMailOptions {
    return {
      from: input.from,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      text: input.bodyText,
      html: input.bodyHtml,
      inReplyTo: input.inReplyTo ?? undefined,
      references: input.references,
      attachments: input.attachments.map((attachment) => ({
        filename: attachment.fileName,
        contentType: attachment.mimeType,
        content: attachment.content,
      })),
    }
  }

  private async refreshAccessToken(account: StoredAccount) {
    const refreshToken = getRefreshToken(account)
    const tokenResponse = await this.exchangeOAuthToken(
      'refresh_token',
      refreshToken,
      this.options.redirectUri,
    )

    if (!tokenResponse.access_token) {
      throw new Error(
        'Yahoo OAuth refresh did not return an access token. Reconnect the mailbox.',
      )
    }

    account.credentials = {
      ...account.credentials,
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token ?? refreshToken,
      tokenType: tokenResponse.token_type ?? 'bearer',
      expiresAt: new Date(
        (this.options.now ?? (() => new Date()))().getTime() +
          (tokenResponse.expires_in ?? 3600) * 1000,
      ).toISOString(),
    }

    return tokenResponse.access_token
  }

  async startOAuth(input: {
    redirectUri: string
    state: string
  }): Promise<OAuthStartResult> {
    this.assertOAuthConfiguration()

    const params = new URLSearchParams({
      client_id: this.options.clientId ?? '',
      redirect_uri: input.redirectUri,
      response_type: 'code',
      language: 'en-us',
      scope: YAHOO_OAUTH_SCOPES.join(' '),
      state: input.state,
      prompt: 'login consent',
    })

    return {
      authorizationUrl: `${YAHOO_AUTH_URL}?${params.toString()}`,
      state: input.state,
    }
  }

  async completeOAuth(input: {
    code: string
    redirectUri: string
  }) {
    const tokenResponse = await this.exchangeOAuthToken(
      'authorization_code',
      input.code,
      input.redirectUri,
    )

    if (!tokenResponse.access_token || !tokenResponse.refresh_token) {
      throw new Error(
        'Yahoo OAuth did not return the expected access and refresh tokens.',
      )
    }

    const userInfo = await this.fetchUserInfo(tokenResponse.access_token)
    const address = userInfo.email ?? userInfo.preferred_username ?? ''

    if (!address) {
      throw new Error('Yahoo OAuth did not return an email address for this account.')
    }

    await this.verifyOAuthMailboxAccess(address, tokenResponse.access_token)

    return {
      address,
      displayName: userInfo.name ?? address,
      credentials: this.buildStoredOauthCredentials({
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        tokenType: tokenResponse.token_type,
        expiresIn: tokenResponse.expires_in,
      }),
    }
  }

  async connect(input: {
    address: string
    appPassword: string
    displayName?: string
  }) {
    const client = this.createImapClient({
      host: YAHOO_IMAP_HOST,
      port: YAHOO_IMAP_PORT,
      secure: true,
      verifyOnly: true,
      auth: {
        user: input.address,
        pass: input.appPassword,
      },
    })

    await client.connect()
    await client.logout()

    return {
      address: input.address,
      displayName: input.displayName ?? input.address,
      credentials: {
        appPassword: input.appPassword,
      },
    }
  }

  async syncInbox(account: StoredAccount): Promise<ProviderSyncResult> {
    const client = this.createImapClient(await this.getImapConfig(account))
    const parseMail = this.options.parseMail ?? simpleParser

    await client.connect()
    const lock = await client.getMailboxLock('INBOX')

    try {
      const messages: ProviderMessageSnapshot[] = []

      for await (const message of client.fetch('1:*', {
        uid: true,
        envelope: true,
        flags: true,
        source: true,
      })) {
        const fetchMessage = message as FetchMessageObject

        if (!fetchMessage.source || !fetchMessage.envelope) {
          continue
        }

        const parsedMail = await parseMail(fetchMessage.source)

        messages.push(
          mapYahooMessageToSnapshot({
            uid: fetchMessage.uid,
            envelope: fetchMessage.envelope,
            flags: fetchMessage.flags ?? new Set<string>(),
            parsedMail,
          }),
        )
      }

      return {
        messages,
        syncedAt: (this.options.now ?? (() => new Date()))().toISOString(),
      }
    } finally {
      lock.release()
      await client.logout()
    }
  }

  async sendCompose(account: StoredAccount, input: OutboundMessageInput) {
    const transport = this.createTransport(await this.getTransportConfig(account))

    try {
      await transport.sendMail(this.buildSendMailOptions(input))
    } finally {
      transport.close()
    }
  }

  async sendReply(account: StoredAccount, input: OutboundMessageInput) {
    await this.sendCompose(account, input)
  }

  async markThreadRead(account: StoredAccount, input: ThreadActionInput) {
    const messageIds = input.providerMessageIds?.map((id) => Number(id)) ?? []

    if (messageIds.length === 0) {
      throw new Error('Missing Yahoo message ids for mark-as-read')
    }

    const client = this.createImapClient(await this.getImapConfig(account))

    await client.connect()
    const lock = await client.getMailboxLock('INBOX')

    try {
      await client.messageFlagsAdd(messageIds, ['\\Seen'], { uid: true })
    } finally {
      lock.release()
      await client.logout()
    }
  }

  async archiveThread(account: StoredAccount, input: ThreadActionInput) {
    const messageIds = input.providerMessageIds?.map((id) => Number(id)) ?? []

    if (messageIds.length === 0) {
      throw new Error('Missing Yahoo message ids for archive')
    }

    const client = this.createImapClient(await this.getImapConfig(account))

    await client.connect()
    const lock = await client.getMailboxLock('INBOX')

    try {
      await client.mailboxCreate('Archive')
      await client.messageMove(messageIds, 'Archive', { uid: true })
    } finally {
      lock.release()
      await client.logout()
    }
  }

  async deleteThread(account: StoredAccount, input: ThreadActionInput) {
    const messageIds = input.providerMessageIds?.map((id) => Number(id)) ?? []

    if (messageIds.length === 0) {
      throw new Error('Missing Yahoo message ids for delete')
    }

    const client = this.createImapClient(await this.getImapConfig(account))

    await client.connect()
    const lock = await client.getMailboxLock('INBOX')

    try {
      await client.messageDelete(messageIds, { uid: true })
    } finally {
      lock.release()
      await client.logout()
    }
  }

  async downloadAttachment(
    account: StoredAccount,
    providerRef: string,
  ): Promise<DownloadedAttachment> {
    const [uidPart, checksum] = providerRef.split(':')
    const uid = Number(uidPart)

    if (!uidPart || !checksum || Number.isNaN(uid)) {
      throw new Error('Invalid Yahoo attachment reference')
    }

    const client = this.createImapClient(await this.getImapConfig(account))
    const parseMail = this.options.parseMail ?? simpleParser

    await client.connect()
    const lock = await client.getMailboxLock('INBOX')

    try {
      for await (const message of client.fetch(String(uid), {
        uid: true,
        source: true,
      })) {
        const fetchMessage = message as FetchMessageObject

        if (!fetchMessage.source) {
          continue
        }

        const parsedMail = await parseMail(fetchMessage.source)
        const attachment = parsedMail.attachments.find(
          (candidate) => candidate.checksum === checksum,
        )

        if (!attachment) {
          continue
        }

        return {
          fileName: attachment.filename ?? 'attachment',
          mimeType: attachment.contentType,
          content: attachment.content,
        }
      }
    } finally {
      lock.release()
      await client.logout()
    }

    throw new Error(`Yahoo attachment not found: ${providerRef}`)
  }

  async disconnect() {}
}
