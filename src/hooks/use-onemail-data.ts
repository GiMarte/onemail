import {
  startTransition,
  useEffect,
  useEffectEvent,
  useState,
} from 'react'

import type {
  ConnectedAccountSummary,
  ThreadDetail,
  ThreadSummary,
} from '../../shared/mail.ts'
import { apiClient, ApiError } from '../api/client'

type PanelMode = 'inbox' | 'thread' | 'compose' | 'accounts'

interface ComposeDraft {
  accountId: string
  to: string
  cc: string
  bcc: string
  subject: string
  bodyText: string
  attachments: File[]
}

interface YahooConnectDraft {
  address: string
  appPassword: string
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    return error.message
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'Something went wrong'
}

function splitRecipients(value: string) {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function createEmptyComposeDraft(accountId = ''): ComposeDraft {
  return {
    accountId,
    to: '',
    cc: '',
    bcc: '',
    subject: '',
    bodyText: '',
    attachments: [],
  }
}

function getDefaultComposeAccountId(
  accounts: ConnectedAccountSummary[],
  selectedThread: ThreadDetail | null,
) {
  return selectedThread?.thread.accountId ?? accounts[0]?.id ?? ''
}

export function useOneMailData() {
  const [accounts, setAccounts] = useState<ConnectedAccountSummary[]>([])
  const [threads, setThreads] = useState<ThreadSummary[]>([])
  const [selectedThreadId, setSelectedThreadId] = useState('')
  const [selectedThread, setSelectedThread] = useState<ThreadDetail | null>(null)
  const [panelMode, setPanelMode] = useState<PanelMode>('inbox')
  const [isBootstrapping, setIsBootstrapping] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [composeDraft, setComposeDraft] = useState<ComposeDraft>(
    createEmptyComposeDraft(),
  )
  const [replyDraft, setReplyDraft] = useState('')
  const [replyAttachments, setReplyAttachments] = useState<File[]>([])
  const [yahooConnectDraft, setYahooConnectDraft] = useState<YahooConnectDraft>({
    address: '',
    appPassword: '',
  })

  async function loadThreadDetail(threadId: string) {
    if (!threadId) {
      startTransition(() => {
        setSelectedThread(null)
      })
      return
    }

    const detail = await apiClient.fetchThread(threadId)

    startTransition(() => {
      setSelectedThread(detail)
    })
  }

  async function reloadSnapshot(preferredThreadId?: string) {
    const [nextAccounts, nextThreads] = await Promise.all([
      apiClient.fetchAccounts(),
      apiClient.fetchThreads(),
    ])
    const nextSelectedThreadId =
      preferredThreadId && nextThreads.some((thread) => thread.id === preferredThreadId)
        ? preferredThreadId
        : selectedThreadId &&
            nextThreads.some((thread) => thread.id === selectedThreadId)
          ? selectedThreadId
          : ''

    startTransition(() => {
      setAccounts(nextAccounts)
      setThreads(nextThreads)
      setSelectedThreadId(nextSelectedThreadId)
      setComposeDraft((currentDraft) => ({
        ...currentDraft,
        accountId:
          currentDraft.accountId ||
          getDefaultComposeAccountId(nextAccounts, selectedThread),
      }))
    })

    if (panelMode === 'thread' && nextSelectedThreadId) {
      await loadThreadDetail(nextSelectedThreadId)
    } else {
      startTransition(() => {
        setSelectedThread(null)
        if (panelMode === 'thread') {
          setPanelMode('inbox')
        }
      })
    }
  }

  const bootstrap = useEffectEvent(async () => {
    setIsBootstrapping(true)

    try {
      await reloadSnapshot()
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    } finally {
      startTransition(() => {
        setIsBootstrapping(false)
      })
    }
  })

  useEffect(() => {
    void bootstrap()
  }, [])

  async function selectThread(threadId: string) {
    startTransition(() => {
      setPanelMode('thread')
      setSelectedThreadId(threadId)
      setSelectedThread(null)
    })

    await loadThreadDetail(threadId)
  }

  async function refreshAll() {
    setIsRefreshing(true)
    setSyncError(null)

    try {
      await apiClient.refreshMail()
      await reloadSnapshot(selectedThreadId)
      startTransition(() => {
        setStatusMessage('Mailbox refreshed')
      })
    } catch (error) {
      startTransition(() => {
        setSyncError(`Refresh failed: ${getErrorMessage(error)}`)
      })
    } finally {
      startTransition(() => {
        setIsRefreshing(false)
      })
    }
  }

  function openCompose() {
    startTransition(() => {
      setPanelMode('compose')
      setComposeDraft((currentDraft) => ({
        ...currentDraft,
        accountId:
          currentDraft.accountId ||
          getDefaultComposeAccountId(accounts, selectedThread),
      }))
    })
  }

  function openAccounts() {
    startTransition(() => {
      setPanelMode('accounts')
    })
  }

  function showInbox() {
    startTransition(() => {
      setPanelMode('inbox')
    })
  }

  async function submitCompose() {
    setIsSubmitting(true)

    try {
      await apiClient.sendCompose({
        accountId: composeDraft.accountId,
        to: splitRecipients(composeDraft.to),
        cc: splitRecipients(composeDraft.cc),
        bcc: splitRecipients(composeDraft.bcc),
        subject: composeDraft.subject,
        bodyText: composeDraft.bodyText,
        bodyHtml: composeDraft.bodyText
          ? `<p>${composeDraft.bodyText.replace(/\n/g, '<br />')}</p>`
          : '',
        attachments: composeDraft.attachments,
      })

      startTransition(() => {
        setComposeDraft(createEmptyComposeDraft(composeDraft.accountId))
        setPanelMode('inbox')
        setStatusMessage('Message sent')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    } finally {
      startTransition(() => {
        setIsSubmitting(false)
      })
    }
  }

  async function submitReply() {
    if (!selectedThreadId) {
      return
    }

    setIsSubmitting(true)

    try {
      await apiClient.sendReply({
        threadId: selectedThreadId,
        bodyText: replyDraft,
        bodyHtml: replyDraft ? `<p>${replyDraft.replace(/\n/g, '<br />')}</p>` : '',
        attachments: replyAttachments,
      })

      startTransition(() => {
        setReplyDraft('')
        setReplyAttachments([])
        setStatusMessage('Reply sent')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    } finally {
      startTransition(() => {
        setIsSubmitting(false)
      })
    }
  }

  async function connectYahoo() {
    setIsSubmitting(true)

    try {
      await apiClient.connectYahoo(yahooConnectDraft)
      await reloadSnapshot(selectedThreadId)
      startTransition(() => {
        setYahooConnectDraft({ address: '', appPassword: '' })
        setStatusMessage('Yahoo account connected')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    } finally {
      startTransition(() => {
        setIsSubmitting(false)
      })
    }
  }

  async function connectGmail() {
    try {
      const authorizationUrl = await apiClient.startGmailConnect()
      window.location.assign(authorizationUrl)
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    }
  }

  async function connectYahooOAuth() {
    try {
      const authorizationUrl = await apiClient.startYahooConnect()
      window.location.assign(authorizationUrl)
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    }
  }

  async function disconnectAccount(accountId: string) {
    setIsSubmitting(true)

    try {
      await apiClient.disconnectAccount(accountId)
      await reloadSnapshot(selectedThreadId)
      startTransition(() => {
        setStatusMessage('Account disconnected')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    } finally {
      startTransition(() => {
        setIsSubmitting(false)
      })
    }
  }

  async function markSelectedThreadRead() {
    if (!selectedThreadId) {
      return
    }

    try {
      await apiClient.markThreadRead(selectedThreadId)

      startTransition(() => {
        setThreads((currentThreads) =>
          currentThreads.map((thread) =>
            thread.id === selectedThreadId ? { ...thread, unreadCount: 0 } : thread,
          ),
        )
        setSelectedThread((currentThread) =>
          currentThread
            ? {
                ...currentThread,
                thread: { ...currentThread.thread, unreadCount: 0 },
                messages: currentThread.messages.map((message) => ({
                  ...message,
                  isRead: true,
                })),
              }
            : currentThread,
        )
        setStatusMessage('Thread marked as read')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    }
  }

  async function removeThread(mode: 'archive' | 'delete') {
    if (!selectedThreadId) {
      return
    }

    try {
      if (mode === 'archive') {
        await apiClient.archiveThread(selectedThreadId)
      } else {
        await apiClient.deleteThread(selectedThreadId)
      }

      const remainingThreads = threads.filter((thread) => thread.id !== selectedThreadId)
      const nextThreadId = remainingThreads[0]?.id ?? ''

      startTransition(() => {
        setThreads(remainingThreads)
        setSelectedThreadId(nextThreadId)
        setSelectedThread(null)
        setPanelMode('inbox')
        setStatusMessage(mode === 'archive' ? 'Thread archived' : 'Thread deleted')
      })
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    }
  }

  async function downloadAttachment(attachmentId: string, fileName: string) {
    try {
      const { blob } = await apiClient.downloadAttachment(attachmentId)
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')

      anchor.href = objectUrl
      anchor.download = fileName
      anchor.click()
      URL.revokeObjectURL(objectUrl)
    } catch (error) {
      startTransition(() => {
        setStatusMessage(getErrorMessage(error))
      })
    }
  }

  return {
    accounts,
    threads,
    selectedThreadId,
    selectedThread,
    panelMode,
    isBootstrapping,
    isRefreshing,
    isSubmitting,
    statusMessage,
    syncError,
    composeDraft,
    replyDraft,
    replyAttachments,
    yahooConnectDraft,
    setComposeDraft,
    setReplyDraft,
    setReplyAttachments,
    setYahooConnectDraft,
    selectThread,
    refreshAll,
    openCompose,
    openAccounts,
    showInbox,
    submitCompose,
    submitReply,
    connectYahoo,
    connectYahooOAuth,
    connectGmail,
    disconnectAccount,
    markSelectedThreadRead,
    archiveSelectedThread: () => removeThread('archive'),
    deleteSelectedThread: () => removeThread('delete'),
    downloadAttachment,
  }
}
