import type { ReactNode } from 'react'

interface AppShellProps {
  sidebar: ReactNode
  contentPanel: ReactNode
  banner?: ReactNode
  actions: ReactNode
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  accountsCount: number
  threadCount: number
  activePanel: 'inbox' | 'thread' | 'compose' | 'accounts'
}

export function AppShell({
  sidebar,
  contentPanel,
  banner,
  actions,
  searchQuery,
  onSearchQueryChange,
  accountsCount,
  threadCount,
  activePanel,
}: AppShellProps) {
  const activePanelLabel =
    activePanel === 'inbox'
      ? 'Inbox'
      : activePanel === 'thread'
        ? 'Conversation'
        : activePanel === 'compose'
          ? 'Drafting'
          : 'Accounts'

  return (
    <div className="onemail-app">
      <header className="app-bar">
        <div className="app-bar__leading">
          <button aria-label="Open navigation" className="menu-button" type="button">
            <span></span>
            <span></span>
            <span></span>
          </button>
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              O
            </div>
            <div className="brand-copy">
              <strong>OneMail</strong>
              <span>Unified mail</span>
            </div>
          </div>
        </div>
        <label className="search-shell">
          <span aria-hidden="true" className="search-shell__prefix">
            Search
          </span>
          <input
            aria-label="Search mail"
            onChange={(event) => onSearchQueryChange(event.target.value)}
            placeholder="Search mail"
            type="search"
            value={searchQuery}
          />
        </label>
        <div className="app-bar__trailing">
          <span className="app-pill">{accountsCount} accounts</span>
          <span className="app-pill">{threadCount} threads</span>
          <span className="app-pill app-pill--state">{activePanelLabel}</span>
          {actions}
        </div>
      </header>
      {banner}
      <main className="mail-frame">
        <aside className="mail-frame__sidebar">{sidebar}</aside>
        <section className="mail-frame__content">{contentPanel}</section>
      </main>
    </div>
  )
}
