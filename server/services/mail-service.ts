import type { ThreadDetail, ThreadSummary } from '../../shared/mail.js'
import {
  AccountRepository,
  type StoredAccount,
} from '../db/repositories/account-repository.js'
import { MailboxRepository } from '../db/repositories/mailbox-repository.js'
import {
  buildAccountScopedThreads,
  type ProviderMessageSnapshot,
} from '../domain/threading.js'
import type {
  DownloadedAttachment,
  OutboundAttachment,
  ProviderRegistry,
} from '../providers/provider-types.js'

export interface ProviderSnapshotInput {
  account: StoredAccount
  messages: ProviderMessageSnapshot[]
  syncedAt: string
}

interface ComposeInput {
  accountId: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  bodyText: string
  bodyHtml: string
  attachments: OutboundAttachment[]
}

interface ReplyInput {
  threadId: string
  bodyText: string
  bodyHtml: string
  attachments: OutboundAttachment[]
}

function normalizeEmailAddress(value: string) {
  const match = /<([^>]+)>/.exec(value)

  return (match?.[1] ?? value).trim()
}

function ensureReplySubject(subject: string) {
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`
}

export class MailService {
  private readonly accountRepository: AccountRepository
  private readonly mailboxRepository: MailboxRepository
  private readonly providers?: ProviderRegistry

  constructor(
    accountRepository: AccountRepository,
    mailboxRepository: MailboxRepository,
    providers?: ProviderRegistry,
  ) {
    this.accountRepository = accountRepository
    this.mailboxRepository = mailboxRepository
    this.providers = providers
  }

  private requireAccount(accountId: string) {
    const account = this.accountRepository.getById(accountId)

    if (!account) {
      throw new Error(`Unknown account: ${accountId}`)
    }

    return account
  }

  private requireProviders() {
    if (!this.providers) {
      throw new Error('Provider registry is not configured')
    }

    return this.providers
  }

  private getProvider(account: StoredAccount) {
    const providers = this.requireProviders()

    return account.provider === 'gmail' ? providers.gmail : providers.yahoo
  }

  saveProviderSnapshot(input: ProviderSnapshotInput) {
    this.accountRepository.save(input.account)

    const threads = buildAccountScopedThreads({
      accountId: input.account.id,
      accountAddress: input.account.address,
      provider: input.account.provider,
      messages: input.messages,
    })

    this.mailboxRepository.replaceAccountMailbox(input.account.id, threads)
    this.accountRepository.touchSync(input.account.id, input.syncedAt)

    return threads
  }

  listThreads(): ThreadSummary[] {
    return this.mailboxRepository.listThreads()
  }

  getThreadDetail(threadId: string): ThreadDetail {
    const detail = this.mailboxRepository.getThread(threadId)

    if (!detail) {
      throw new Error(`Unknown thread: ${threadId}`)
    }

    return detail
  }

  selectReplyAccount(threadId: string) {
    const detail = this.mailboxRepository.getThread(threadId)

    if (!detail) {
      return null
    }

    return this.accountRepository.getById(detail.thread.accountId)
  }

  async syncAllAccounts() {
    const accounts = this.accountRepository.list()

    for (const account of accounts) {
      const provider = this.getProvider(account)
      const result = await provider.syncInbox(account)

      this.saveProviderSnapshot({
        account,
        messages: result.messages,
        syncedAt: result.syncedAt,
      })
    }

    return {
      accountsSynced: accounts.length,
      threadCount: this.listThreads().length,
    }
  }

  async sendCompose(input: ComposeInput) {
    const account = this.requireAccount(input.accountId)
    const provider = this.getProvider(account)

    await provider.sendCompose(account, {
      from: account.address,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      bodyText: input.bodyText,
      bodyHtml: input.bodyHtml,
      attachments: input.attachments,
    })
  }

  async sendReply(input: ReplyInput) {
    const detail = this.getThreadDetail(input.threadId)
    const account = this.requireAccount(detail.thread.accountId)
    const provider = this.getProvider(account)
    const lastMessage = detail.messages.at(-1)

    if (!lastMessage) {
      throw new Error(`Thread has no messages: ${input.threadId}`)
    }

    const references = [...lastMessage.references]

    if (
      lastMessage.messageIdHeader &&
      !references.includes(lastMessage.messageIdHeader)
    ) {
      references.push(lastMessage.messageIdHeader)
    }

    const replyTo =
      lastMessage.direction === 'incoming'
        ? normalizeEmailAddress(lastMessage.from)
        : detail.thread.participants.find(
            (participant) =>
              normalizeEmailAddress(participant).toLowerCase() !==
              account.address.toLowerCase(),
          ) ?? normalizeEmailAddress(lastMessage.from)

    await provider.sendReply(account, {
      from: account.address,
      to: [replyTo],
      cc: [],
      bcc: [],
      subject: ensureReplySubject(lastMessage.subject),
      bodyText: input.bodyText,
      bodyHtml: input.bodyHtml,
      attachments: input.attachments,
      providerThreadId: detail.thread.providerThreadId,
      inReplyTo: lastMessage.messageIdHeader,
      references,
    })
  }

  async markThreadRead(threadId: string) {
    const context = this.mailboxRepository.getThreadActionContext(threadId)

    if (!context) {
      throw new Error(`Unknown thread: ${threadId}`)
    }

    const account = this.requireAccount(context.thread.accountId)
    const provider = this.getProvider(account)

    await provider.markThreadRead(account, {
      providerThreadId: context.thread.providerThreadId,
      providerMessageIds: context.providerMessageIds,
    })

    this.mailboxRepository.markThreadAsRead(threadId)
  }

  async archiveThread(threadId: string) {
    const context = this.mailboxRepository.getThreadActionContext(threadId)

    if (!context) {
      throw new Error(`Unknown thread: ${threadId}`)
    }

    const account = this.requireAccount(context.thread.accountId)
    const provider = this.getProvider(account)

    await provider.archiveThread(account, {
      providerThreadId: context.thread.providerThreadId,
      providerMessageIds: context.providerMessageIds,
    })

    this.mailboxRepository.removeThread(threadId)
  }

  async deleteThread(threadId: string) {
    const context = this.mailboxRepository.getThreadActionContext(threadId)

    if (!context) {
      throw new Error(`Unknown thread: ${threadId}`)
    }

    const account = this.requireAccount(context.thread.accountId)
    const provider = this.getProvider(account)

    await provider.deleteThread(account, {
      providerThreadId: context.thread.providerThreadId,
      providerMessageIds: context.providerMessageIds,
    })

    this.mailboxRepository.removeThread(threadId)
  }

  async downloadAttachment(attachmentId: string): Promise<DownloadedAttachment> {
    const attachment = this.mailboxRepository.getAttachmentById(attachmentId)

    if (!attachment) {
      throw new Error(`Unknown attachment: ${attachmentId}`)
    }

    const account = this.requireAccount(attachment.accountId)
    const provider = this.getProvider(account)
    const downloaded = await provider.downloadAttachment(account, attachment.providerRef)

    return {
      fileName: downloaded.fileName || attachment.fileName,
      mimeType: downloaded.mimeType || attachment.mimeType,
      content: downloaded.content,
    }
  }
}
