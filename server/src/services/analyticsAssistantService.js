import AcademicTerm from '../models/AcademicTerm.js';
import { getAnalyticsAssistantData } from './analyticsService.js';
import { redact } from './chat/assistantInterpreter.js';
import { askJson } from './llm/jsonLlm.js';
import { AppError } from '../utils/AppError.js';

const MAX_QUESTION_LENGTH = 1000;
const COURSE_CODE = /\b([A-Z]{2,5})\s*-?\s*(\d{3,4})\b/i;
const ROOM_CODE = /\broom\s+([A-Z0-9][A-Z0-9.-]*)\b/i;
const TERM = /\b(Winter|Spring|Summer|First\s+Makeup|Second\s+Makeup)\s+(\d{4})\s*[/-]\s*(\d{4})\b/i;
const COURSE_CODE_PATTERN = /\b[A-Z]{2,5}\s?\d{3,4}\b/g;
const NUMBER_PATTERN = /\b\d+(?:\.\d+)?%?\b/g;

const SYSTEM_PROMPT = [
  'You answer questions about the university Capacity & Demand Analytics dashboard.',
  'Use only the supplied aggregated dashboard data. Do not invent values, courses, rooms, causes or recommendations.',
  'The data contains no student-level records. Never identify or infer information about individual students.',
  'If the requested metric is absent, say so plainly. Distinguish student demand, published seats, assigned seats, room utilization, and seat fill rates.',
  'Room utilization is aggregated by day and time block; it does not rank individual rooms by utilization.',
  'Keep the answer concise and directly answer the question. Return JSON with one string field named "answer".',
].join(' ');

const normalizeNumber = (value) => String(Number(String(value).replace('%', '')));
const normalizeCode = (value) => value.replace(/\s/g, '').toUpperCase();

export function parseAnalyticsQuestion(question) {
  const text = String(question ?? '').trim();
  if (!text) throw new AppError('Question is required.', 400);
  if (text.length > MAX_QUESTION_LENGTH) {
    throw new AppError(`Question is too long (maximum ${MAX_QUESTION_LENGTH} characters).`, 400);
  }

  const query = {};
  const courseMatch = COURSE_CODE.exec(text);
  if (courseMatch) query.courseCode = `${courseMatch[1]} ${courseMatch[2]}`.toUpperCase();

  const roomMatch = ROOM_CODE.exec(text);
  if (roomMatch && /^[A-Z0-9][A-Z0-9.-]*$/i.test(roomMatch[1])) {
    if (/[.-]/.test(roomMatch[1])) query.room = roomMatch[1];
    const building = /^([A-Z]\d*)/i.exec(roomMatch[1]);
    if (building) query.building = building[1].toUpperCase();
  }
  if (!query.building) {
    const buildingMatch = /\bbuilding\s+([A-Z]\d+)\b/i.exec(text);
    if (buildingMatch) query.building = buildingMatch[1].toUpperCase();
  }

  const componentMatch = /\b(lecture|tutorial|lab)s?\b/i.exec(text);
  if (componentMatch) query.componentType = componentMatch[1].toLowerCase();

  if (/\balmost full\b/i.test(text)) query.status = 'almost_full';
  else if (/\bunderused\b/i.test(text)) query.status = 'underused';
  else if (/\bfull\b/i.test(text)) query.status = 'full';
  else if (/\bbalanced\b/i.test(text)) query.status = 'balanced';

  const termMatch = TERM.exec(text);
  if (termMatch) {
    query.termLabel = `${termMatch[1].replace(/\s+/g, ' ')} ${termMatch[2]}/${termMatch[3]}`;
  }
  return query;
}

function compactGroups(groups = []) {
  const busiest = [...groups].sort((a, b) => b.utilizationPercent - a.utilizationPercent).slice(0, 8);
  const leastUsed = [...groups].sort((a, b) => a.utilizationPercent - b.utilizationPercent).slice(0, 8);
  return [...new Map([...busiest, ...leastUsed].map((group) => [
    `${group.offeringId}:${group.componentType}:${group.groupNumber}`,
    group,
  ])).values()]
    .map(({ courseCode, courseName, componentType, groupNumber, day, startTime, endTime, room, building, capacity, assigned, remaining, utilizationPercent, status }) => ({
      courseCode,
      courseName,
      componentType,
      groupNumber,
      day,
      startTime,
      endTime,
      room,
      building,
      capacity,
      assigned,
      remaining,
      utilizationPercent,
      status,
    }));
}

function compactCells(cells = []) {
  return cells.map(({ day, startTime, endTime, roomsInUseCount, totalRoomsCount, utilizationPercent, roomsInUse = [] }) => ({
      day,
      startTime,
      endTime,
      roomsInUseCount,
      totalRoomsCount,
      utilizationPercent,
      roomsInUse: roomsInUse.slice(0, 8),
    }));
}

export function compactAnalyticsAssistantData(views) {
  return {
    term: views.summary.term
      ? {
          season: views.summary.term.season,
          academicYear: views.summary.term.academicYear,
          status: views.summary.term.status,
        }
      : null,
    summary: {
      empty: views.summary.empty,
      totalPublishedSeats: views.summary.totalPublishedSeats,
      totalAssignedSeats: views.summary.totalAssignedSeats,
      overallSeatUtilizationPercent: views.summary.overallSeatUtilizationPercent,
      roomUtilizationPercent: views.summary.roomUtilizationPercent,
      totalRoomsCount: views.summary.totalRoomsCount,
      totalGroups: views.summary.totalGroups,
      fullGroupsCount: views.summary.fullGroupsCount,
      almostFullGroupsCount: views.summary.almostFullGroupsCount,
      underusedGroupsCount: views.summary.underusedGroupsCount,
      shortageCoursesCount: views.summary.shortageCoursesCount,
      totalSeatShortage: views.summary.totalSeatShortage,
      hotspotsCount: views.summary.hotspotsCount,
    },
    demandSupply: {
      shortageCoursesCount: views.demandSupply.shortageCoursesCount,
      totalSeatShortage: views.demandSupply.totalSeatShortage,
      courses: views.demandSupply.courses.slice(0, 12).map((course) => ({
        courseCode: course.courseCode,
        courseName: course.courseName,
        totalDemand: course.totalDemand,
        forcedDemand: course.forcedDemand,
        standardDemand: course.standardDemand,
        maxShortage: course.maxShortage,
        components: course.components.map(({ componentType, demand, publishedSeats, assignedSeats, shortage, hasShortage }) => ({
          componentType,
          demand,
          publishedSeats,
          assignedSeats,
          shortage,
          hasShortage,
        })),
      })),
    },
    fillRates: {
      courses: views.fillRates.courses.slice(0, 12).map(({ courseCode, courseName, totalCapacity, totalAssigned, groupCount, remaining, utilizationPercent, status }) => ({
        courseCode,
        courseName,
        totalCapacity,
        totalAssigned,
        groupCount,
        remaining,
        utilizationPercent,
        status,
      })),
      groups: compactGroups(views.fillRates.groups),
    },
    roomUtilization: {
      overallUtilizationPercent: views.utilization.overallUtilizationPercent,
      totalRoomsCount: views.utilization.totalRoomsCount,
      cells: compactCells(views.utilization.cells),
    },
    hotspots: {
      totalRequests: views.hotspots.totalRequests,
      mostRequestedFrom: views.hotspots.mostRequestedFrom.slice(0, 8),
      mostRequestedReplacements: views.hotspots.mostRequestedReplacements.slice(0, 8),
    },
    recommendations: views.recommendations.recommendations.slice(0, 10).map(({ category, severity, title, detail, metrics }) => ({
      category,
      severity,
      title,
      detail,
      metrics,
    })),
  };
}

export function isAnalyticsAnswerGrounded(answer, question, data) {
  const source = `${question} ${JSON.stringify(data)}`;
  const allowedNumbers = new Set((source.match(NUMBER_PATTERN) || []).map(normalizeNumber));
  const answerNumbers = (String(answer).match(NUMBER_PATTERN) || []).map(normalizeNumber);
  const allowedCodes = new Set((source.match(COURSE_CODE_PATTERN) || []).map(normalizeCode));
  const answerCodes = (String(answer).match(COURSE_CODE_PATTERN) || []).map(normalizeCode);
  return answerNumbers.every((value) => allowedNumbers.has(value)) &&
    answerCodes.every((value) => allowedCodes.has(value));
}

export function buildAnalyticsFallback(question, data) {
  const term = data.term ? `${data.term.season} ${data.term.academicYear}` : 'the selected term';
  const lower = String(question).toLowerCase();
  if (data.summary.empty) return `No published capacity and demand analytics data is available for ${term}.`;

  if (/hotspot|slot.?change|request/.test(lower)) {
    const top = data.hotspots.mostRequestedFrom[0];
    if (!top) return `There are ${data.hotspots.totalRequests} slot-change requests recorded for ${term}, with no ranked hotspot in the available data.`;
    return `For ${term}, the most requested slot is ${top.courseCode} ${top.componentType} ${top.groupNumber} on ${top.day} at ${top.startTime}, with ${top.requestCount} request(s).`;
  }

  if (/room|utili[sz]ation|heat ?map/.test(lower)) {
    const requestedDay = /\b(Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday)\b/i.exec(question)?.[1];
    const requestedTime = /\b(\d{1,2}:\d{2})\b/.exec(question)?.[1];
    const exactCell = requestedDay && requestedTime
      ? data.roomUtilization.cells.find((cell) =>
          cell.day.toLowerCase() === requestedDay.toLowerCase() &&
          cell.startTime === requestedTime.padStart(5, '0'),
        )
      : null;
    const top = exactCell || [...data.roomUtilization.cells].sort((a, b) => b.utilizationPercent - a.utilizationPercent)[0];
    if (requestedDay && requestedTime && !exactCell) {
      return `Room utilization for ${requestedDay} at ${requestedTime} is not present in the available ${term} analytics data.`;
    }
    if (/\bwhich rooms?\b|most utilized room|highest room utilization/.test(lower)) {
      if (!top) return `The dashboard does not have a per-room utilization ranking for ${term}.`;
      return `The dashboard reports room use by time block rather than ranking individual rooms. For ${term}, the busiest block is ${top.day} at ${top.startTime}, with ${top.utilizationPercent}% utilization (${top.roomsInUseCount} of ${top.totalRoomsCount} rooms).`;
    }
    if (!top) return `Room utilization is ${data.roomUtilization.overallUtilizationPercent}% across ${data.roomUtilization.totalRoomsCount} room(s) for ${term}.`;
    return `For ${term}, room utilization averages ${data.roomUtilization.overallUtilizationPercent}%. The busiest time block is ${top.day} at ${top.startTime}, with ${top.utilizationPercent}% utilization (${top.roomsInUseCount} of ${top.totalRoomsCount} rooms).`;
  }

  const requestedStatus = /\bunderused\b/.test(lower)
    ? { key: 'underused', label: 'underused', count: data.summary.underusedGroupsCount }
    : /\balmost full\b/.test(lower)
      ? { key: 'almost_full', label: 'almost-full', count: data.summary.almostFullGroupsCount }
      : /\bfull\b/.test(lower)
        ? { key: 'full', label: 'full', count: data.summary.fullGroupsCount }
        : /\bbalanced\b/.test(lower)
          ? { key: 'balanced', label: 'balanced', count: data.summary.totalGroups - data.summary.fullGroupsCount - data.summary.almostFullGroupsCount - data.summary.underusedGroupsCount }
          : null;
  if (requestedStatus) {
    const groups = data.fillRates.groups.filter((group) => group.status === requestedStatus.key);
    if (!groups.length) return `There are ${requestedStatus.count} ${requestedStatus.label} group(s) for ${term}; no matching group details are available in this view.`;
    const examples = groups.slice(0, 3).map((group) =>
      `${group.courseCode} ${group.componentType} ${group.groupNumber} (${group.utilizationPercent}%)`,
    );
    return `There are ${requestedStatus.count} ${requestedStatus.label} group(s) for ${term}. Examples: ${examples.join(', ')}.`;
  }

  if (/fill|full group/.test(lower)) {
    const top = [...data.fillRates.groups].sort((a, b) => b.utilizationPercent - a.utilizationPercent)[0];
    if (!top) return `There are ${data.summary.totalGroups} published group(s) for ${term}, but no group-level fill-rate details are available.`;
    return `For ${term}, ${top.courseCode} ${top.componentType} ${top.groupNumber} is the fullest listed group at ${top.utilizationPercent}% (${top.assigned} of ${top.capacity} seats).`;
  }

  if (/recommend/.test(lower)) {
    const recommendation = data.recommendations[0];
    return recommendation
      ? `The highest-priority recommendation for ${term} is: ${recommendation.title}. ${recommendation.detail}`
      : `There are no rule-based recommendations for ${term}.`;
  }

  if (/shortage|demand|supply|seat|course/.test(lower)) {
    const courses = data.demandSupply.courses.filter((course) => course.maxShortage > 0).slice(0, 3);
    if (!courses.length) return `There are no course seat shortages in the available ${term} data.`;
    return `For ${term}, there are ${data.summary.shortageCoursesCount} course(s) with a total shortage of ${data.summary.totalSeatShortage} seats. The largest listed gaps are ${courses.map((course) => `${course.courseCode} (${course.maxShortage} seats)`).join(', ')}.`;
  }

  return `For ${term}, ${data.summary.totalPublishedSeats} seats are published and ${data.summary.totalAssignedSeats} are assigned (${data.summary.overallSeatUtilizationPercent}% seat utilization). There are ${data.summary.shortageCoursesCount} course shortage(s) totaling ${data.summary.totalSeatShortage} seats, and ${data.summary.hotspotsCount} slot-change requests.`;
}

export async function answerAnalyticsWithLlm(question, data, filters = {}) {
  const meta = {};
  const safeQuestion = redact(String(question).trim()).clean;
  try {
    const result = await askJson(
      SYSTEM_PROMPT,
      JSON.stringify({ question: safeQuestion, filters, analytics: data }),
      (value) => {
        const answer = typeof value?.answer === 'string' ? value.answer.trim() : '';
        if (answer.length < 8 || answer.length > 1200) throw new Error('The model returned an unusable analytics answer.');
        return { answer };
      },
      { attempts: 1, timeoutMs: 15000, noWait: true, maxTokens: 400, meta },
    );
    if (isAnalyticsAnswerGrounded(result.answer, safeQuestion, data)) {
      return { answer: result.answer, model: meta.provider || null, source: 'llm' };
    }
    console.warn('[analytics-assistant] Rejected an answer that contained unsupported figures or courses.');
  } catch (error) {
    console.warn('[analytics-assistant] LLM unavailable; using data-backed fallback.', error?.code || error?.status || error?.name);
  }
  return null;
}

async function resolveTermFilter(query) {
  if (!query.termLabel) return query;
  const [season, years] = query.termLabel.split(/\s+(?=\d{4}\/\d{4}$)/);
  const [startYear, endYear] = years.split('/');
  const escapedSeason = season.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const term = await AcademicTerm.findOne({
    season: new RegExp(`^${escapedSeason}$`, 'i'),
    academicYear: new RegExp(`^${startYear}\\s*[/-]\\s*${endYear}$`, 'i'),
  }).select('_id').lean();
  if (!term) throw new AppError(`No analytics data is available for ${query.termLabel}.`, 404);
  const filters = Object.fromEntries(Object.entries(query).filter(([key]) => key !== 'termLabel'));
  return { ...filters, termId: String(term._id) };
}

function cleanPageFilters(filters) {
  if (filters === undefined || filters === null) return {};
  if (typeof filters !== 'object' || Array.isArray(filters)) {
    throw new AppError('Analytics filters must be an object.', 400);
  }
  const allowed = ['termId', 'building', 'room', 'courseCode', 'componentType', 'status'];
  const result = {};
  for (const key of allowed) {
    const value = filters[key];
    if (value === undefined || value === null || value === '') continue;
    if (typeof value !== 'string' || value.length > 80) {
      throw new AppError(`Invalid analytics filter "${key}".`, 400);
    }
    result[key] = value.trim();
  }
  return result;
}

export async function answerAnalyticsQuestion(question, pageFilters = {}) {
  const parsedFilters = parseAnalyticsQuestion(question);
  const { termLabel, ...questionFilters } = parsedFilters;
  const combinedFilters = { ...cleanPageFilters(pageFilters), ...questionFilters };
  const filters = termLabel
    ? await resolveTermFilter({ ...combinedFilters, termLabel })
    : combinedFilters;
  const views = await getAnalyticsAssistantData(filters);
  const data = compactAnalyticsAssistantData(views);
  const modelAnswer = await answerAnalyticsWithLlm(question, data, filters);
  if (modelAnswer) return { ...modelAnswer, term: data.term, filters };

  return {
    answer: buildAnalyticsFallback(question, data),
    model: null,
    term: data.term,
    filters,
    source: 'fallback',
  };
}
