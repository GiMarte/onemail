import './App.css'

import { useState } from 'react'

import { AppShell } from './components/app-shell'
import { AccountPanel } from './components/account-panel'
import { ComposePanel } from './components/compose-panel'
import { Sidebar } from './components/sidebar'
import { StatusBanner } from './components/status-banner'
import { ThreadDetailPanel } from './components/thread-detail'
import { ThreadList } from './components/thread-list'
import { useOneMailData } from './hooks/use-onemail-data'

function App() {
  const [searchQuery, setSearchQuery] = useState('')

  const {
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
    archiveSelectedThread,
    deleteSelectedThread,
    downloadAttachment,
  } = useOneMailData()

  const normalizedSearchQuery = searchQuery.trim().toLowerCase()
  const filteredThreads =
    normalizedSearchQuery.length === 0
      ? threads
      : threads.filter((thread) => {
          const searchableFields = [
            thread.subject,
            thread.snippet,
            thread.accountAddress,
            thread.provider,
            ...thread.participants,
          ]

          return searchableFields.some((field) =>
            field.toLowerCase().includes(normalizedSearchQuery),
          )
        })

  const isThreadDetailLoading =
    panelMode === 'thread' &&
    selectedThreadId.length > 0 &&
    selectedThread?.thread.id !== selectedThreadId

  function handleSearchQueryChange(value: string) {
    setSearchQuery(value)

    if (value.trim().length > 0 && panelMode !== 'inbox') {
      showInbox()
    }
  }

  const contentPanel =
    normalizedSearchQuery.length > 0 || panelMode === 'inbox' ? (
      <ThreadList
        isLoading={isBootstrapping || isRefreshing || isSubmitting}
        onSelectThread={(threadId) => void selectThread(threadId)}
        searchQuery={searchQuery}
        selectedThreadId={selectedThreadId}
        threads={filteredThreads}
      />
    ) : panelMode === 'compose' ? (
      <ComposePanel
        accounts={accounts}
        draft={composeDraft}
        onDraftChange={(patch) =>
          setComposeDraft((currentDraft) => ({ ...currentDraft, ...patch }))
        }
        onSubmit={() => void submitCompose()}
      />
    ) : panelMode === 'accounts' ? (
        <AccountPanel
          accounts={accounts}
          onConnectGmail={() => void connectGmail()}
          onConnectYahooOAuth={() => void connectYahooOAuth()}
          onConnectYahoo={() => void connectYahoo()}
          onDisconnectAccount={(accountId) => void disconnectAccount(accountId)}
        onYahooAddressChange={(value) =>
          setYahooConnectDraft((draft) => ({ ...draft, address: value }))
        }
        onYahooAppPasswordChange={(value) =>
          setYahooConnectDraft((draft) => ({ ...draft, appPassword: value }))
        }
        yahooAddress={yahooConnectDraft.address}
        yahooAppPassword={yahooConnectDraft.appPassword}
      />
    ) : panelMode === 'thread' ? (
      <ThreadDetailPanel
        isLoading={isThreadDetailLoading}
        onArchive={() => void archiveSelectedThread()}
        onBack={showInbox}
        onDelete={() => void deleteSelectedThread()}
        onDownloadAttachment={(attachmentId, fileName) =>
          void downloadAttachment(attachmentId, fileName)
        }
        onMarkRead={() => void markSelectedThreadRead()}
        onReplyAttachmentsChange={setReplyAttachments}
        onReplyDraftChange={setReplyDraft}
        onSubmitReply={() => void submitReply()}
        replyAttachments={replyAttachments}
        replyDraft={replyDraft}
        threadDetail={selectedThread}
      />
    ) : null

  return (
    <AppShell
      activePanel={normalizedSearchQuery.length > 0 ? 'inbox' : panelMode}
      accountsCount={accounts.length}
      actions={
        <button
          className="topbar-button"
          onClick={() => void refreshAll()}
          type="button"
        >
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      }
      banner={
        <>
          {statusMessage ? <StatusBanner message={statusMessage} tone="info" /> : null}
          {syncError ? <StatusBanner message={syncError} tone="error" /> : null}
        </>
      }
      contentPanel={contentPanel}
      onSearchQueryChange={handleSearchQueryChange}
      searchQuery={searchQuery}
      sidebar={
        <Sidebar
          accounts={accounts}
          activePanel={normalizedSearchQuery.length > 0 ? 'inbox' : panelMode}
          onShowAccounts={openAccounts}
          onShowCompose={openCompose}
          onShowInbox={showInbox}
          threadCount={threads.length}
        />
      }
      threadCount={threads.length}
    />
  )
}

export default App
