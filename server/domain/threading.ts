import type {
  AttachmentSummary,
  MailProvider,
  MessageDetail,
  ThreadSummary,
} from '../../shared/mail.js'
import type { StoredThreadSnapshot } from '../db/repositories/mailbox-repository.js'

export interface ProviderMessageSnapshot {
  providerMessageId: string
  providerThreadId?: string
  subject: string
  snippet: string
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  bodyText: string
  bodyHtml: string
  sentAt: string
  isRead: boolean
  direction: MessageDetail['direction']
  messageIdHeader: string | null
  inReplyTo: string | null
  references: string[]
  attachments: AttachmentSummary[]
}

interface BuildThreadsInput {
  accountId: string
  accountAddress: string
  provider: MailProvider
  messages: ProviderMessageSnapshot[]
}

function encodeStableId(value: string) {
  return Buffer.from(value).toString('base64url')
}

function normalizeSubject(subject: string) {
  return subject.replace(/^(re|fw|fwd):\s*/i, '').trim() || '(no subject)'
}

function getThreadSourceKey(provider: MailProvider, message: ProviderMessageSnapshot) {
  if (provider === 'gmail' && message.providerThreadId) {
    return `gmail:${message.providerThreadId}`
  }

  const rootReference = message.references[0]
  const yahooKey =
    rootReference ??
    message.inReplyTo ??
    message.messageIdHeader ??
    `subject:${normalizeSubject(message.subject).toLowerCase()}`

  return `yahoo:${yahooKey}`
}

function sortBySentAt<T extends { sentAt: string }>(items: T[]) {
  return [...items].sort((left, right) => left.sentAt.localeCompare(right.sentAt))
}

function buildParticipants(messages: ProviderMessageSnapshot[]) {
  const seen = new Set<string>()

  for (const message of messages) {
    for (const candidate of [message.from, ...message.to, ...message.cc, ...message.bcc]) {
      const normalized = candidate.trim()

      if (normalized.length > 0) {
        seen.add(normalized)
      }
    }
  }

  return [...seen]
}

export function buildAccountScopedThreads(input: BuildThreadsInput): StoredThreadSnapshot[] {
  const groupedMessages = new Map<string, ProviderMessageSnapshot[]>()

  for (const message of input.messages) {
    const sourceKey = getThreadSourceKey(input.provider, message)
    const bucket = groupedMessages.get(sourceKey) ?? []

    bucket.push(message)
    groupedMessages.set(sourceKey, bucket)
  }

  return [...groupedMessages.entries()]
    .map(([sourceKey, bucket]) => {
      const sortedMessages = sortBySentAt(bucket)
      const latestMessage = sortedMessages.at(-1) ?? sortedMessages[0]
      const firstMessage = sortedMessages[0]
      const threadId = `${input.accountId}:${input.provider}:${encodeStableId(sourceKey)}`

      const thread = {
        id: threadId,
        accountId: input.accountId,
        accountAddress: input.accountAddress,
        provider: input.provider,
        providerThreadId: firstMessage.providerThreadId,
        subject: normalizeSubject(firstMessage.subject),
        snippet: latestMessage.snippet || latestMessage.bodyText.slice(0, 160),
        participants: buildParticipants(sortedMessages),
        lastMessageAt: latestMessage.sentAt,
        unreadCount: sortedMessages.filter((message) => !message.isRead).length,
      } satisfies ThreadSummary

      const messages = sortedMessages.map((message) => ({
        id: `${threadId}:${encodeStableId(message.providerMessageId)}`,
        threadId,
        accountId: input.accountId,
        providerMessageId: message.providerMessageId,
        direction: message.direction,
        subject: normalizeSubject(message.subject),
        from: message.from,
        to: message.to,
        cc: message.cc,
        bcc: message.bcc,
        messageIdHeader: message.messageIdHeader,
        inReplyTo: message.inReplyTo,
        references: message.references,
        bodyText: message.bodyText,
        bodyHtml: message.bodyHtml,
        sentAt: message.sentAt,
        isRead: message.isRead,
        attachments: message.attachments,
      }) satisfies MessageDetail)

      return { thread, messages }
    })
    .sort((left, right) => right.thread.lastMessageAt.localeCompare(left.thread.lastMessageAt))
}
