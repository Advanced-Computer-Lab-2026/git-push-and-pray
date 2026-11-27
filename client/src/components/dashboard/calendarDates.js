import { ROLES } from '../../constants/roles';

const campusDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
});
const campusTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit',
});

export function dateKey(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(campusDate.formatToParts(date).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function termEvents(terms, role, summary) {
  const fields = [
    ['termStart', 'Term begins'], ['teachingStart', 'Teaching begins'],
    ['teachingEnd', 'Last teaching day'], ['termEnd', 'Term ends'],
  ];
  if (role !== ROLES.NORMAL_STUDENT) fields.push(['advisingDeadline', 'Advising deadline']);
  if (![ROLES.ADVISING_STUDENT, ROLES.ADVISOR].includes(role)) fields.push(['normalSwapDeadline', 'Group swap deadline']);
  return terms.flatMap(term => fields.flatMap(([field, title]) => {
    const value = term.dates?.[field];
    const date = dateKey(value);
    if (!date) return [];
    const isDeadline = field.endsWith('Deadline');
    const workload = field === 'advisingDeadline' && summary?.term &&
      summary.term.season === term.season && summary.term.academicYear === term.academicYear;
    const detail = [term.season, term.academicYear].filter(Boolean).join(' ');
    return [{
      id: `${term._id}-${field}`, date, title, isDeadline,
      detail: workload ? `${detail} · ${summary.openScheduleCount} open schedules` : detail,
      expires: isDeadline && String(value).includes('T') ? new Date(value).getTime() : null,
      time: isDeadline && String(value).includes('T') ? campusTime.format(new Date(value)) : '',
      link: workload && summary.openScheduleCount > 0 ? summary.link : null,
    }];
  })).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export function dayClasses(date, schedule, term) {
  const start = dateKey(term?.dates?.teachingStart);
  const end = dateKey(term?.dates?.teachingEnd);
  if (!start || !end || date < start || date > end) return [];
  const weekday = new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return schedule?.week?.find(day => day.day === weekday)?.sessions || [];
}
