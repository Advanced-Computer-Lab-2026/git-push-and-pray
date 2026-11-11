import Button from './Button';
import Icon from './Icon';

// Designed empty / loading / error states shared by every list and page.

export function EmptyState({ title = 'Nothing here yet', description, action }) {
  return (
    <div className="state-block" role="status">
      <Icon name="inbox" size={28} className="state-icon" />
      <h2 className="state-title">{title}</h2>
      {description && <p className="state-text">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <div className="state-block state-block--error" role="alert">
      <Icon name="alert" size={28} className="state-icon" />
      <h2 className="state-title">{title}</h2>
      {message && <p className="state-text">{message}</p>}
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

// Skeleton rows: `lines` placeholder bars announced once as "Loading".
export function LoadingSkeleton({ lines = 4, label = 'Loading' }) {
  return (
    <div className="skeleton-group" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">{label}…</span>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className="skeleton-line" style={{ width: `${100 - (index % 3) * 12}%` }} aria-hidden="true" />
      ))}
    </div>
  );
}
