export type MailProvider = 'gmail' | 'yahoo'

export type AccountStatus =
  | 'connected'
  | 'reauth_required'
  | 'invalid_credentials'
  | 'provider_unavailable'

export interface HealthResponse {
  status: 'ok'
}

export interface ConnectedAccountSummary {
  id: string
  provider: MailProvider
  address: string
  displayName: string
  status: AccountStatus
  lastSyncAt: string | null
}

export interface ThreadSummary {
  id: string
  accountId: string
  accountAddress: string
  provider: MailProvider
  providerThreadId?: string
  subject: string
  snippet: string
  participants: string[]
  lastMessageAt: string
  unreadCount: number
}

export interface AttachmentSummary {
  id: string
  fileName: string
  mimeType: string
  size: number
  providerRef: string
}

export interface MessageDetail {
  id: string
  threadId: string
  accountId: string
  providerMessageId: string
  direction: 'incoming' | 'outgoing'
  subject: string
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  messageIdHeader: string | null
  inReplyTo: string | null
  references: string[]
  bodyText: string
  bodyHtml: string
  sentAt: string
  isRead: boolean
  attachments: AttachmentSummary[]
}

export interface ThreadDetail {
  thread: ThreadSummary
  messages: MessageDetail[]
}
