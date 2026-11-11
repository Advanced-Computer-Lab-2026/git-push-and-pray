// Display formatting shared by every page, so dates and labels read the same everywhere.

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const LONG_DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

const toDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// "11 Oct 2026"; `fallback` when the value is missing or unreadable.
export function formatDate(value, fallback = 'Not set') {
  const date = toDate(value);
  return date ? DATE.format(date) : fallback;
}

// "11 Oct 2026, 19:43"
export function formatDateTime(value, fallback = 'Not set') {
  const date = toDate(value);
  return date ? DATE_TIME.format(date) : fallback;
}

// "Tuesday 10 November"
export function formatLongDay(value = new Date()) {
  const date = toDate(value);
  return date ? LONG_DAY.format(date).replace(',', '') : '';
}

// "Just now", "10 mins ago", "Yesterday", then the date: quicker to scan than a timestamp in a list.
export function formatRelativeTime(value) {
  const date = toDate(value);
  if (!date) return '';
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(date);
}

// Stored values such as "probation", "ready_for_review" or "normal-student" read as labels: "Probation", "Ready for review".
export function humanize(value, fallback = 'Not set') {
  const text = String(value ?? '').trim();
  if (!text) return fallback;
  const spaced = text.replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// 1 course, 2 courses
export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
