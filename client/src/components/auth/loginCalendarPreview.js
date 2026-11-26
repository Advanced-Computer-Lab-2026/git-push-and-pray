import { ROLES } from '../../constants/roles';
import { termEvents } from '../dashboard/calendarDates';

// Public example data. Keep the deadline visibility rules shared with the signed-in calendar.
const term = {
  _id: 'preview', season: 'Winter', academicYear: '2026/27',
  dates: {
    teachingStart: '2026-09-26', advisingDeadline: '2026-10-06T14:00:00Z',
    normalSwapDeadline: '2026-10-08T14:00:00Z',
  },
};

export const perspectives = [
  { role: ROLES.NORMAL_STUDENT, label: 'Normal student', day: 0, classes: true },
  { role: ROLES.ADVISING_STUDENT, label: 'Advising student', day: 3, classes: true },
  { role: ROLES.ADVISOR, label: 'Advisor', day: 3, workload: 3 },
  { role: ROLES.COORDINATOR, label: 'Coordinator', day: 5, workload: 8 },
  { role: ROLES.ADMINISTRATOR, label: 'Administrator', day: 3, workload: 16 },
];

const courses = {
  math: ['Mathematics', 'Lecture', 'H1', 'Dr. Mona Adel', 'MATH 201'],
  data: ['Data Structures', 'Tutorial', 'C2.201', 'Omar Hassan', 'CSEN 301'],
  lab: ['Digital Logic', 'Lab', 'B4.105', 'Salma Youssef', 'ELCT 201'],
  design: ['Software Design', 'Lecture', 'H4', 'Dr. Nadia Ali', 'CSEN 402'],
  networks: ['Computer Networks', 'Tutorial', 'C3.204', 'Karim Amin', 'NETW 301'],
};
const slots = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15']];
const sessions = [
  ['math', 'data', 'lab'], [null, 'design', 'networks'], ['data', null, 'math'],
  [null, 'networks', 'lab', 'design'], ['math', 'lab'], [null, 'design', 'data'], [],
];
const advisingSessions = [
  [null, 'data'], ['math', null, 'design'], ['lab', 'networks'],
  [null, 'networks', 'lab'], ['math'], [null, 'design'], [],
];

const deadlineNotes = {
  [ROLES.NORMAL_STUDENT]: 'Submit group swap requests before the window closes.',
  [ROLES.ADVISING_STUDENT]: 'Review your course selections with your advisor.',
  [ROLES.ADVISOR]: 'Review your advisees’ open schedules before the deadline.',
  [ROLES.COORDINATOR]: 'Review pending schedule changes for the term.',
  [ROLES.ADMINISTRATOR]: 'Check the term’s remaining open schedules.',
};

export function previewWeek(perspective) {
  const summary = perspective.workload && { term, openScheduleCount: perspective.workload };
  const events = termEvents([term], perspective.role, summary);
  const timetable = perspective.role === ROLES.ADVISING_STUDENT ? advisingSessions : sessions;
  return timetable.map((courseIds, day) => {
    const date = new Date(Date.UTC(2026, 9, 3 + day));
    const key = date.toISOString().slice(0, 10);
    const entries = perspective.classes ? courseIds.flatMap((id, slot) => {
      if (!id) return [];
      const [title, type, room, instructor, code] = courses[id];
      const [time, end] = slots[slot];
      return [{ title, type, time, subtitle: type + ' · ' + room,
        details: [code + ' · Group 1', time + '–' + end + ' · Room ' + room, instructor] }];
    }) : [];
    for (const event of events.filter(item => item.date === key)) {
      entries.push({ title: event.title, type: 'Deadline', time: event.time, subtitle: event.detail,
        details: [deadlineNotes[perspective.role], 'Due at ' + event.time + ' · Cairo time'] });
    }
    const label = date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    const caption = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return { date, label, caption, entries };
  });
}
