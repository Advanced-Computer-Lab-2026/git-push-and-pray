// "08:30" -> 510 minutes after midnight; null when the value is not a time.
export const toMinutes = (value) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// Stable identity for a session, shared by the day arc and the Today list.
export const sessionKey = (session) => `${session.courseCode}-${session.type}-${session.startTime}`;

// 95 -> "1h 35m", 40 -> "40m"
export const formatDuration = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return `${hours}h ${rest}m`;
  if (hours) return `${hours}h`;
  return `${rest}m`;
};

// Relative time for notifications: "just now", "5m ago", "3h ago", "2d ago", else a date.
export const timeAgo = (value, now = Date.now()) => {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return '';
  const minutes = Math.max(0, Math.round((now - time) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
