import type { ConnectedAccountSummary } from '../../shared/mail.ts'

interface ComposePanelProps {
  accounts: ConnectedAccountSummary[]
  draft: {
    accountId: string
    to: string
    cc: string
    bcc: string
    subject: string
    bodyText: string
    attachments: File[]
  }
  onDraftChange: (
    patch: Partial<{
      accountId: string
      to: string
      cc: string
      bcc: string
      subject: string
      bodyText: string
      attachments: File[]
    }>,
  ) => void
  onSubmit: () => void
}

export function ComposePanel({
  accounts,
  draft,
  onDraftChange,
  onSubmit,
}: ComposePanelProps) {
  return (
    <div className="card card--detail">
      <div className="card__header">
        <div>
          <p className="eyebrow">Compose</p>
          <h2>New message</h2>
          <p className="section-copy">
            Choose the real mailbox that should send this message.
          </p>
        </div>
      </div>
      <div className="field-stack">
        <label htmlFor="compose-account">From account</label>
        <p className="field-helper">
          Select the connected account that should appear as the sender.
        </p>
      </div>
      <select
        id="compose-account"
        onChange={(event) => onDraftChange({ accountId: event.target.value })}
        value={draft.accountId}
      >
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.address}
          </option>
        ))}
      </select>
      <div className="field-stack">
        <label htmlFor="compose-to">To</label>
        <p className="field-helper">Add one or more recipients separated by commas.</p>
      </div>
      <input
        id="compose-to"
        onChange={(event) => onDraftChange({ to: event.target.value })}
        value={draft.to}
      />
      <label htmlFor="compose-cc">Cc</label>
      <input
        id="compose-cc"
        onChange={(event) => onDraftChange({ cc: event.target.value })}
        value={draft.cc}
      />
      <label htmlFor="compose-bcc">Bcc</label>
      <input
        id="compose-bcc"
        onChange={(event) => onDraftChange({ bcc: event.target.value })}
        value={draft.bcc}
      />
      <label htmlFor="compose-subject">Subject</label>
      <input
        id="compose-subject"
        onChange={(event) => onDraftChange({ subject: event.target.value })}
        value={draft.subject}
      />
      <label htmlFor="compose-message">Message</label>
      <textarea
        id="compose-message"
        onChange={(event) => onDraftChange({ bodyText: event.target.value })}
        rows={8}
        value={draft.bodyText}
      />
      <label className="file-picker">
        <span>Attachments</span>
        <span aria-hidden="true" className="field-helper">
          Files are attached before send.
        </span>
        <input
          multiple
          onChange={(event) =>
            onDraftChange({ attachments: Array.from(event.target.files ?? []) })
          }
          type="file"
        />
      </label>
      {draft.attachments.length > 0 ? (
        <p className="attachment-caption">{draft.attachments.length} file(s) attached</p>
      ) : null}
      <button className="primary-button" onClick={onSubmit} type="button">
        Send message
      </button>
    </div>
  )
}
