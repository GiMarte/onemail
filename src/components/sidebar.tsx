import type { ConnectedAccountSummary } from '../../shared/mail.ts'

interface SidebarProps {
  accounts: ConnectedAccountSummary[]
  threadCount: number
  activePanel: 'inbox' | 'thread' | 'compose' | 'accounts'
  onShowInbox: () => void
  onShowCompose: () => void
  onShowAccounts: () => void
}

export function Sidebar({
  accounts,
  threadCount,
  activePanel,
  onShowInbox,
  onShowCompose,
  onShowAccounts,
}: SidebarProps) {
  return (
    <div className="sidebar-panel">
      <button
        className={`compose-trigger ${activePanel === 'compose' ? 'compose-trigger--active' : ''}`}
        onClick={onShowCompose}
        type="button"
      >
        Compose
      </button>
      <div className="sidebar-panel__group">
        <p className="sidebar-panel__label">Mail</p>
        <button
          className={`nav-chip ${activePanel === 'inbox' || activePanel === 'thread' ? 'nav-chip--active' : ''}`}
          onClick={onShowInbox}
          type="button"
        >
          <span>Inbox</span>
          <small aria-hidden="true">{threadCount} threads</small>
        </button>
        <button
          className={`nav-chip ${activePanel === 'accounts' ? 'nav-chip--active' : ''}`}
          onClick={onShowAccounts}
          type="button"
        >
          <span>Accounts</span>
          <small aria-hidden="true">{accounts.length} connected</small>
        </button>
      </div>
      <div className="sidebar-panel__group">
        <p className="sidebar-panel__label">Mailbox totals</p>
        <div className="sidebar-stat">
          <span>{accounts.length}</span>
          <small>connected</small>
        </div>
        <div className="sidebar-stat">
          <span>{threadCount}</span>
          <small>in inbox</small>
        </div>
      </div>
      <div className="sidebar-panel__group sidebar-panel__accounts">
        <p className="sidebar-panel__label">Mailboxes</p>
        {accounts.map((account) => (
          <article className="account-pill" key={account.id}>
            <div className="account-pill__topline">
              <strong>{account.provider === 'gmail' ? 'Gmail' : 'Yahoo'}</strong>
              <span className="soft-badge">{account.status}</span>
            </div>
            <span>{account.address}</span>
          </article>
        ))}
      </div>
    </div>
  )
}
