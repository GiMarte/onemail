import type { ConnectedAccountSummary } from '../../shared/mail.ts'

interface AccountPanelProps {
  accounts: ConnectedAccountSummary[]
  yahooAddress: string
  yahooAppPassword: string
  onYahooAddressChange: (value: string) => void
  onYahooAppPasswordChange: (value: string) => void
  onConnectYahoo: () => void
  onConnectYahooOAuth: () => void
  onConnectGmail: () => void
  onDisconnectAccount: (accountId: string) => void
}

export function AccountPanel({
  accounts,
  yahooAddress,
  yahooAppPassword,
  onYahooAddressChange,
  onYahooAppPasswordChange,
  onConnectYahoo,
  onConnectYahooOAuth,
  onConnectGmail,
  onDisconnectAccount,
}: AccountPanelProps) {
  return (
    <div className="card card--detail">
      <div className="card__header">
        <div>
          <p className="eyebrow">Connections</p>
          <h2>Mailboxes</h2>
          <p className="section-copy">
            Gmail connects through Google OAuth. Yahoo connects with an app password.
          </p>
        </div>
      </div>
      <div className="account-panel__group">
        <p className="field-helper">
          Start the Google sign-in flow for a Gmail mailbox.
        </p>
        <button className="primary-button" onClick={onConnectGmail} type="button">
          Connect Gmail
        </button>
      </div>
      <div className="account-panel__group">
        <p className="field-helper">
          Preferred path: Yahoo sign-in redirect with local token storage. Requires a
          Yahoo developer app approved for restricted mail scopes.
        </p>
        <button className="primary-button" onClick={onConnectYahooOAuth} type="button">
          Connect Yahoo
        </button>
      </div>
      <div className="account-panel__group">
        <p className="sidebar-panel__label">Yahoo manual fallback</p>
        <label htmlFor="yahoo-email">Yahoo email</label>
        <p className="field-helper">
          Use this only if you are staying on Yahoo app passwords instead of Yahoo OAuth.
        </p>
        <input
          id="yahoo-email"
          onChange={(event) => onYahooAddressChange(event.target.value)}
          type="email"
          value={yahooAddress}
        />
        <label htmlFor="yahoo-password">App password</label>
        <p className="field-helper">
          Generate the Yahoo app password in your account security settings.
        </p>
        <input
          id="yahoo-password"
          onChange={(event) => onYahooAppPasswordChange(event.target.value)}
          type="password"
          value={yahooAppPassword}
        />
        <button onClick={onConnectYahoo} type="button">
          Connect Yahoo with app password
        </button>
      </div>
      <div className="account-panel__group">
        <p className="sidebar-panel__label">Linked right now</p>
        {accounts.map((account) => (
          <article className="connected-account" key={account.id}>
            <div>
              <strong>{account.address}</strong>
              <p>{account.provider}</p>
            </div>
            <button onClick={() => onDisconnectAccount(account.id)} type="button">
              Disconnect
            </button>
          </article>
        ))}
      </div>
    </div>
  )
}
