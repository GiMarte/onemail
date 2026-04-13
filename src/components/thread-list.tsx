import type { ThreadSummary } from '../../shared/mail.ts'

interface ThreadListProps {
  threads: ThreadSummary[]
  selectedThreadId: string
  isLoading: boolean
  searchQuery?: string
  onSelectThread: (threadId: string) => void
}

export function ThreadList({
  threads,
  selectedThreadId,
  isLoading,
  searchQuery = '',
  onSelectThread,
}: ThreadListProps) {
  const showSkeleton = isLoading && threads.length === 0
  const searchActive = searchQuery.trim().length > 0

  function getLeadParticipant(thread: ThreadSummary) {
    return (
      thread.participants.find((participant) => participant !== thread.accountAddress) ??
      thread.accountAddress
    )
  }

  return (
    <div className="card card--thread-list">
      <div className="card__header">
        <div>
          <p className="eyebrow">{searchActive ? 'Search' : 'Inbox'}</p>
          <h2>{searchActive ? 'Search results' : 'All mail'}</h2>
          {searchActive ? (
            <p className="section-copy">Showing matches for "{searchQuery.trim()}".</p>
          ) : null}
        </div>
        {isLoading ? <span className="soft-badge">Refreshing</span> : null}
      </div>
      <div className="thread-list">
        {showSkeleton
          ? Array.from({ length: 3 }, (_, index) => (
              <div className="thread-skeleton" key={`thread-skeleton-${index}`}>
                <span className="thread-skeleton__line thread-skeleton__line--title"></span>
                <span className="thread-skeleton__line thread-skeleton__line--body"></span>
                <span className="thread-skeleton__line thread-skeleton__line--meta"></span>
              </div>
            ))
          : null}
        {threads.map((thread) => (
          <button
            aria-pressed={thread.id === selectedThreadId}
            className={`thread-row ${thread.id === selectedThreadId ? 'thread-row--selected' : ''}`}
            key={thread.id}
            onClick={() => onSelectThread(thread.id)}
            type="button"
          >
            <div className="thread-row__line">
              <strong className="thread-row__sender">{getLeadParticipant(thread)}</strong>
              <div className="thread-row__summary">
                <span className="thread-row__subject">{thread.subject}</span>
                <span className="thread-row__snippet">{thread.snippet}</span>
              </div>
              <span className="thread-row__time">
                {new Date(thread.lastMessageAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="thread-row__meta">
              <span>{thread.accountAddress}</span>
              <span className="thread-row__state">
                {thread.unreadCount > 0 ? `${thread.unreadCount} unread` : 'read'}
              </span>
            </div>
          </button>
        ))}
        {!showSkeleton && threads.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state__headline">
              {searchActive ? 'No matching threads.' : 'No synced threads yet.'}
            </p>
            <p>
              {searchActive
                ? 'Try a sender, subject, mailbox address, or another keyword.'
                : 'Connect a mailbox or refresh to start your desk.'}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  )
}
