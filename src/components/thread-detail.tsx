import type { ThreadDetail } from '../../shared/mail.ts'

interface ThreadDetailProps {
  threadDetail: ThreadDetail | null
  isLoading: boolean
  replyDraft: string
  replyAttachments: File[]
  onReplyDraftChange: (value: string) => void
  onReplyAttachmentsChange: (files: File[]) => void
  onSubmitReply: () => void
  onBack: () => void
  onMarkRead: () => void
  onArchive: () => void
  onDelete: () => void
  onDownloadAttachment: (attachmentId: string, fileName: string) => void
}

export function ThreadDetailPanel({
  threadDetail,
  isLoading,
  replyDraft,
  replyAttachments,
  onReplyDraftChange,
  onReplyAttachmentsChange,
  onSubmitReply,
  onBack,
  onMarkRead,
  onArchive,
  onDelete,
  onDownloadAttachment,
}: ThreadDetailProps) {
  if (!threadDetail) {
    return (
      <div className="card card--detail">
        <div className="card__header card__header--detail">
          <div className="detail-header__lead">
            <button className="back-button" onClick={onBack} type="button">
              Back to inbox
            </button>
            <div>
              <p className="eyebrow">Conversation</p>
              <h2>{isLoading ? 'Opening thread' : 'No thread selected'}</h2>
            </div>
          </div>
        </div>
        <div className="empty-state">
          <p className="empty-state__headline">
            {isLoading ? 'Loading messages.' : 'No thread selected.'}
          </p>
          <p>
            {isLoading
              ? 'Pulling the latest thread detail for this mailbox.'
              : 'Choose a conversation from the inbox to inspect messages, attachments, and reply flow.'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="card card--detail">
      <div className="card__header card__header--detail">
        <div className="detail-header__lead">
          <button className="back-button" onClick={onBack} type="button">
            Back to inbox
          </button>
          <div>
            <p className="eyebrow">Conversation</p>
            <h2>{threadDetail.thread.subject}</h2>
            <p className="thread-detail__account">
              Mailbox: {threadDetail.thread.accountAddress}
            </p>
          </div>
        </div>
        <div className="detail-actions">
          <button onClick={onMarkRead} type="button">
            Mark read
          </button>
          <button onClick={onArchive} type="button">
            Archive
          </button>
          <button className="danger-button" onClick={onDelete} type="button">
            Delete
          </button>
        </div>
      </div>
      <div className="message-stack">
        {threadDetail.messages.map((message) => (
          <article className="message-card" key={message.id}>
            <div className="message-card__meta">
              <div>
                <p className="message-card__label">
                  {message.direction === 'incoming' ? 'From' : 'Sent by'}
                </p>
                <strong>{message.from}</strong>
              </div>
              <span>{new Date(message.sentAt).toLocaleString()}</span>
            </div>
            <p>{message.bodyText}</p>
            {message.attachments.length > 0 ? (
              <div className="attachment-row">
                {message.attachments.map((attachment) => (
                  <button
                    className="attachment-chip"
                    key={attachment.id}
                    onClick={() =>
                      onDownloadAttachment(attachment.id, attachment.fileName)
                    }
                    type="button"
                  >
                    {attachment.fileName}
                  </button>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </div>
      <div className="reply-box">
        <div className="reply-box__header">
          <p className="eyebrow">Reply</p>
        </div>
        <label htmlFor="reply-message">Reply message</label>
        <textarea
          id="reply-message"
          onChange={(event) => onReplyDraftChange(event.target.value)}
          rows={5}
          value={replyDraft}
        />
        <label className="file-picker">
          <span>Reply attachments</span>
          <input
            multiple
            onChange={(event) =>
              onReplyAttachmentsChange(Array.from(event.target.files ?? []))
            }
            type="file"
          />
        </label>
        {replyAttachments.length > 0 ? (
          <p className="attachment-caption">{replyAttachments.length} file(s) attached</p>
        ) : null}
        <button className="primary-button" onClick={onSubmitReply} type="button">
          Send reply
        </button>
      </div>
    </div>
  )
}
