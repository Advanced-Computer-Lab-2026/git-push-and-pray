import { createHash } from 'node:crypto';
import AcademicTerm from '../models/AcademicTerm.js';
import CalendarIntegration from '../models/CalendarIntegration.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { AppError } from '../utils/AppError.js';
import {
  calendarApiRequest,
  decryptCalendarTokens,
  encryptCalendarTokens,
  refreshCalendarTokens,
} from './calendarProviderService.js';

const TIME_ZONE = 'Africa/Cairo';
const MICROSOFT_TIME_ZONE = 'Egypt Standard Time';
const DAY_NUMBERS = Object.freeze({
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
});
const GOOGLE_DAYS = Object.freeze({
  Sunday: 'SU',
  Monday: 'MO',
  Tuesday: 'TU',
  Wednesday: 'WE',
  Thursday: 'TH',
  Friday: 'FR',
  Saturday: 'SA',
});

const dateOnly = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new AppError('The academic term has invalid teaching dates.', 409);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
};

function plusDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function occurrenceDates(day, teachingStart, teachingEnd) {
  const dayNumber = DAY_NUMBERS[day];
  if (dayNumber === undefined) throw new AppError(`Unsupported schedule day: ${day}.`, 409);
  const start = dateOnly(teachingStart);
  const end = dateOnly(teachingEnd);
  if (start > end) throw new AppError('The academic term teaching dates are invalid.', 409);

  const startDay = new Date(`${start}T00:00:00.000Z`).getUTCDay();
  const first = plusDays(start, (dayNumber - startDay + 7) % 7);
  if (first > end) return null;

  const weeks = Math.floor(
    (new Date(`${end}T00:00:00.000Z`).getTime() - new Date(`${first}T00:00:00.000Z`).getTime()) /
      (7 * 24 * 60 * 60 * 1000),
  );
  return { first, last: plusDays(first, weeks * 7), count: weeks + 1 };
}

function slotKey(scheduleId, course, slot) {
  const source = [
    scheduleId,
    course.courseCode,
    course.courseName,
    slot.type,
    slot.groupNumber,
    slot.day,
    slot.startTime,
    slot.endTime,
  ].join('|');
  return createHash('sha256').update(source).digest('hex');
}

function validateTimeRange(slot) {
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(slot.startTime) || !timePattern.test(slot.endTime) || slot.startTime >= slot.endTime) {
    throw new AppError('A schedule slot has invalid start or end times.', 409);
  }
}

export function buildRecurringEvents(schedule, term) {
  const teachingStart = term?.dates?.teachingStart;
  const teachingEnd = term?.dates?.teachingEnd;
  if (!teachingStart || !teachingEnd) {
    throw new AppError('The current academic term is missing teaching start or end dates.', 409);
  }

  const events = new Map();
  for (const course of schedule.courses || []) {
    for (const slot of course.slots || []) {
      validateTimeRange(slot);
      const occurrences = occurrenceDates(slot.day, teachingStart, teachingEnd);
      if (!occurrences) continue;

      const key = slotKey(schedule._id, course, slot);
      events.set(key, {
        key,
        courseCode: course.courseCode,
        courseName: course.courseName,
        slotType: slot.type,
        day: slot.day,
        startDate: occurrences.first,
        lastOccurrenceDate: occurrences.last,
        occurrenceCount: occurrences.count,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room || '',
        instructor: slot.instructor || '',
      });
    }
  }
  return [...events.values()];
}

function eventDescription(event) {
  const slotType = event.slotType
    ? `${event.slotType[0].toUpperCase()}${event.slotType.slice(1)}`
    : 'Unknown';
  return [
    `Course: ${event.courseCode} - ${event.courseName}`,
    `Slot type: ${slotType}`,
    event.instructor ? `Instructor: ${event.instructor}` : '',
  ].filter(Boolean).join('\n');
}

export function googleEventPayload(event, { includeId = false } = {}) {
  return {
    ...(includeId ? { id: `guc${event.key}` } : {}),
    summary: `${event.courseCode} - ${event.courseName}`,
    description: eventDescription(event),
    location: event.room,
    start: {
      dateTime: `${event.startDate}T${event.startTime}:00`,
      timeZone: TIME_ZONE,
    },
    end: {
      dateTime: `${event.startDate}T${event.endTime}:00`,
      timeZone: TIME_ZONE,
    },
    recurrence: [
      `RRULE:FREQ=WEEKLY;BYDAY=${GOOGLE_DAYS[event.day]};COUNT=${event.occurrenceCount}`,
    ],
  };
}

export function microsoftEventPayload(event) {
  const day = new Date(`${event.startDate}T00:00:00.000Z`).getUTCDay();
  const graphDays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return {
    subject: `${event.courseCode} - ${event.courseName}`,
    body: { contentType: 'text', content: eventDescription(event) },
    location: { displayName: event.room },
    start: {
      dateTime: `${event.startDate}T${event.startTime}:00`,
      timeZone: MICROSOFT_TIME_ZONE,
    },
    end: {
      dateTime: `${event.startDate}T${event.endTime}:00`,
      timeZone: MICROSOFT_TIME_ZONE,
    },
    recurrence: {
      pattern: { type: 'weekly', interval: 1, daysOfWeek: [graphDays[day]], firstDayOfWeek: 'saturday' },
      range: {
        type: 'endDate',
        startDate: event.startDate,
        endDate: event.lastOccurrenceDate,
        recurrenceTimeZone: MICROSOFT_TIME_ZONE,
      },
    },
    transactionId: `guc-${event.key}`,
  };
}

export async function findCurrentProcessedSchedule(userId, now = new Date()) {
  const schedules = await StudentSchedule.find({ student: userId, status: 'Processed' })
    .sort({ updatedAt: -1 })
    .lean();
  if (schedules.length === 0) throw new AppError('A processed schedule is required before calendar sync.', 409);

  const terms = await AcademicTerm.find({ _id: { $in: schedules.map((schedule) => schedule.termId) } }).lean();
  const today = dateOnly(now);
  const currentTermIds = new Set(
    terms
      .filter((term) => {
        if (!term.dates?.teachingStart || !term.dates?.teachingEnd) return false;
        return dateOnly(term.dates.teachingStart) <= today && today <= dateOnly(term.dates.teachingEnd);
      })
      .map((term) => String(term._id)),
  );
  const schedule = schedules.find((item) => currentTermIds.has(String(item.termId)));
  if (!schedule) throw new AppError('A processed schedule for the current teaching term is required.', 409);
  const term = terms.find((item) => String(item._id) === String(schedule.termId));
  return { schedule, term };
}

async function validAccessToken(integration) {
  const tokens = decryptCalendarTokens(integration.encryptedTokens);
  if (tokens.expiresAt && new Date(tokens.expiresAt).getTime() > Date.now() + 60_000) {
    return tokens.accessToken;
  }

  const refreshed = await refreshCalendarTokens(integration.provider, tokens.refreshToken);
  integration.encryptedTokens = encryptCalendarTokens(refreshed);
  integration.scopes = refreshed.scopes;
  integration.tokenExpiresAt = refreshed.expiresAt;
  await integration.save();
  return refreshed.accessToken;
}

async function upsertEvent(provider, accessToken, event, existingId) {
  if (provider === 'google') {
    const eventId = existingId || `guc${event.key}`;
    const path = `/calendars/primary/events/${encodeURIComponent(eventId)}`;
    if (existingId) {
      const result = await calendarApiRequest(provider, accessToken, 'PATCH', path, googleEventPayload(event));
      if (result.status !== 404) return eventId;
    }

    try {
      await calendarApiRequest(
        provider,
        accessToken,
        'POST',
        '/calendars/primary/events',
        googleEventPayload(event, { includeId: true }),
      );
    } catch (error) {
      if (error.statusCode !== 502) throw error;
      const update = await calendarApiRequest(provider, accessToken, 'PATCH', path, googleEventPayload(event));
      if (update.status === 404) throw error;
    }
    return eventId;
  }

  if (existingId) {
    const path = `/me/events/${encodeURIComponent(existingId)}`;
    const result = await calendarApiRequest(provider, accessToken, 'PATCH', path, microsoftEventPayload(event));
    if (result.status !== 404) return existingId;
  }
  const result = await calendarApiRequest(
    provider,
    accessToken,
    'POST',
    '/me/events',
    microsoftEventPayload(event),
  );
  if (!result.data?.id) throw new AppError('Calendar provider did not return an event ID.', 502);
  return result.data.id;
}

async function deleteEvent(provider, accessToken, eventId) {
  const path = provider === 'google'
    ? `/calendars/primary/events/${encodeURIComponent(eventId)}`
    : `/me/events/${encodeURIComponent(eventId)}`;
  await calendarApiRequest(provider, accessToken, 'DELETE', path);
}

export async function syncProcessedSchedule(userId, provider) {
  const integration = await CalendarIntegration.findOne({ user: userId, provider }).select('+encryptedTokens');
  if (!integration) throw new AppError('Connect a calendar before syncing.', 409);

  const { schedule, term } = await findCurrentProcessedSchedule(userId);
  const events = buildRecurringEvents(schedule, term);
  const accessToken = await validAccessToken(integration);
  const previous = new Map(integration.events.map((event) => [event.key, event.providerEventId]));
  const next = [];

  for (const event of events) {
    const providerEventId = await upsertEvent(provider, accessToken, event, previous.get(event.key));
    next.push({ key: event.key, providerEventId });
    previous.delete(event.key);
  }

  for (const eventId of previous.values()) await deleteEvent(provider, accessToken, eventId);

  integration.events = next;
  integration.lastSyncedAt = new Date();
  integration.lastSyncedSchedule = schedule._id;
  integration.lastSyncedTerm = term._id;
  await integration.save();

  return { provider, eventCount: next.length, syncedAt: integration.lastSyncedAt };
}

export async function getCalendarConnections(userId) {
  const integrations = await CalendarIntegration.find({ user: userId })
    .select('provider scopes lastSyncedAt lastSyncedTerm createdAt')
    .lean();
  return integrations.map((integration) => ({
    provider: integration.provider,
    scopes: integration.scopes,
    connectedAt: integration.createdAt,
    lastSyncedAt: integration.lastSyncedAt,
    termId: integration.lastSyncedTerm,
  }));
}
