interface StatusBannerProps {
  tone: 'info' | 'error'
  message: string
}

export function StatusBanner({ tone, message }: StatusBannerProps) {
  return (
    <div className={`status-banner status-banner--${tone}`} role="status">
      <span className="status-banner__tone">
        {tone === 'error' ? 'Desk issue' : 'Desk status'}
      </span>
      <div className="status-banner__copy">
        <strong>{tone === 'error' ? 'Attention required' : 'Update'}</strong>
        <span>{message}</span>
      </div>
    </div>
  )
}
