import { Buffer } from 'node:buffer'

import type { StoredAccount } from '../db/repositories/account-repository.js'
import type { ProviderMessageSnapshot } from '../domain/threading.js'

export interface ConnectedProviderAccount {
  address: string
  displayName: string
  credentials: Record<string, unknown>
}

export interface OAuthStartResult {
  authorizationUrl: string
  state: string
}

export interface OutboundAttachment {
  fileName: string
  mimeType: string
  content: Buffer
}

export interface OutboundMessageInput {
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  bodyText: string
  bodyHtml: string
  attachments: OutboundAttachment[]
  providerThreadId?: string
  inReplyTo?: string | null
  references?: string[]
}

export interface ThreadActionInput {
  providerThreadId?: string
  providerMessageIds?: string[]
}

export interface ProviderSyncResult {
  messages: ProviderMessageSnapshot[]
  syncedAt: string
}

export interface DownloadedAttachment {
  fileName: string
  mimeType: string
  content: Buffer
}

export interface GmailProvider {
  startOAuth(input: {
    redirectUri: string
    state: string
  }): Promise<OAuthStartResult>
  completeOAuth(input: {
    code: string
    redirectUri: string
  }): Promise<ConnectedProviderAccount>
  syncInbox(account: StoredAccount): Promise<ProviderSyncResult>
  sendCompose(account: StoredAccount, input: OutboundMessageInput): Promise<void>
  sendReply(account: StoredAccount, input: OutboundMessageInput): Promise<void>
  markThreadRead(account: StoredAccount, input: ThreadActionInput): Promise<void>
  archiveThread(account: StoredAccount, input: ThreadActionInput): Promise<void>
  deleteThread(account: StoredAccount, input: ThreadActionInput): Promise<void>
  downloadAttachment(
    account: StoredAccount,
    providerRef: string,
  ): Promise<DownloadedAttachment>
  disconnect(account: StoredAccount): Promise<void>
}

export interface YahooProvider {
  startOAuth(input: {
    redirectUri: string
    state: string
  }): Promise<OAuthStartResult>
  completeOAuth(input: {
    code: string
    redirectUri: string
  }): Promise<ConnectedProviderAccount>
  connect(input: {
    address: string
    appPassword: string
    displayName?: string
  }): Promise<ConnectedProviderAccount>
  syncInbox(account: StoredAccount): Promise<ProviderSyncResult>
  sendCompose(account: StoredAccount, input: OutboundMessageInput): Promise<void>
  sendReply(account: StoredAccount, input: OutboundMessageInput): Promise<void>
  markThreadRead(account: StoredAccount, input: ThreadActionInput): Promise<void>
  archiveThread(account: StoredAccount, input: ThreadActionInput): Promise<void>
  deleteThread(account: StoredAccount, input: ThreadActionInput): Promise<void>
  downloadAttachment(
    account: StoredAccount,
    providerRef: string,
  ): Promise<DownloadedAttachment>
  disconnect(account: StoredAccount): Promise<void>
}

export interface ProviderRegistry {
  gmail: GmailProvider
  yahoo: YahooProvider
}

function createUnsupportedError(provider: string) {
  return new Error(`${provider} provider is not configured yet`)
}

export function createUnsupportedProviderRegistry(): ProviderRegistry {
  return {
    gmail: {
      async startOAuth() {
        throw createUnsupportedError('Gmail')
      },
      async completeOAuth() {
        throw createUnsupportedError('Gmail')
      },
      async syncInbox() {
        throw createUnsupportedError('Gmail')
      },
      async sendCompose() {
        throw createUnsupportedError('Gmail')
      },
      async sendReply() {
        throw createUnsupportedError('Gmail')
      },
      async markThreadRead() {
        throw createUnsupportedError('Gmail')
      },
      async archiveThread() {
        throw createUnsupportedError('Gmail')
      },
      async deleteThread() {
        throw createUnsupportedError('Gmail')
      },
      async downloadAttachment() {
        throw createUnsupportedError('Gmail')
      },
      async disconnect() {},
    },
    yahoo: {
      async startOAuth() {
        throw createUnsupportedError('Yahoo')
      },
      async completeOAuth() {
        throw createUnsupportedError('Yahoo')
      },
      async connect() {
        throw createUnsupportedError('Yahoo')
      },
      async syncInbox() {
        throw createUnsupportedError('Yahoo')
      },
      async sendCompose() {
        throw createUnsupportedError('Yahoo')
      },
      async sendReply() {
        throw createUnsupportedError('Yahoo')
      },
      async markThreadRead() {
        throw createUnsupportedError('Yahoo')
      },
      async archiveThread() {
        throw createUnsupportedError('Yahoo')
      },
      async deleteThread() {
        throw createUnsupportedError('Yahoo')
      },
      async downloadAttachment() {
        throw createUnsupportedError('Yahoo')
      },
      async disconnect() {},
    },
  }
}
