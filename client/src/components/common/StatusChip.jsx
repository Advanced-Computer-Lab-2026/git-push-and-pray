import Badge from './Badge';

// Maps a free-text status to a semantic tone. Colour is never the only signal: the label is always shown.
const TONES = {
  success: ['active', 'approved', 'accepted', 'complete', 'completed', 'processed', 'valid', 'passed', 'published', 'paid'],
  warning: ['pending', 'draft', 'upcoming', 'review', 'in review', 'submitted', 'warning'],
  error: ['rejected', 'failed', 'invalid', 'cancelled', 'canceled', 'blocked', 'overdue', 'error'],
  info: ['info', 'new', 'open', 'scheduled'],
};

function toneFor(status) {
  const key = String(status ?? '').trim().toLowerCase();
  return Object.keys(TONES).find((tone) => TONES[tone].includes(key)) || 'neutral';
}

export default function StatusChip({ status, tone, children }) {
  return <Badge variant={tone || toneFor(status)}>{children ?? status}</Badge>;
}
