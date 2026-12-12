import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ROLES } from '../../../constants/roles';
import { apiClient } from '../../../services/apiClient';
import { courseService } from '../../../services/courseService';
import { offeringService } from '../../../services/offeringService';
import { termService } from '../../../services/termService';
import { createGraduationPlan, getStudentGraduationStatus } from '../../../services/graduationService';
import { createTemplate, getTemplateOptions } from '../../../services/scheduleTemplateService';
import { buildGroup, draftPlan, parseSlot, parseTimes } from './actions/builders';
import { useAssistant } from './useAssistant';

vi.mock('../../../services/apiClient', () => ({ apiClient: { post: vi.fn(), get: vi.fn() }, default: { post: vi.fn() } }));
vi.mock('../../../services/courseService', () => ({ courseService: { getCourses: vi.fn() } }));
vi.mock('../../../services/termService', () => ({ termService: { getTerms: vi.fn() } }));
vi.mock('../../../services/offeringService', () => ({ offeringService: { getOfferings: vi.fn(), createOffering: vi.fn(), updateSlot: vi.fn(), deleteSlot: vi.fn() } }));
vi.mock('../../../services/graduationService', async (original) => ({ ...(await original()), getStudentGraduationStatus: vi.fn(), createGraduationPlan: vi.fn() }));
vi.mock('../../../services/scheduleTemplateService', async (original) => ({ ...(await original()), getTemplateOptions: vi.fn(), createTemplate: vi.fn() }));

const TERM = { _id: 't1', season: 'Spring', academicYear: '2026/2027' };
const CSEN = { _id: 'c1', code: 'CSEN 301', name: 'Data Structures' };

function setup(role) {
  const navigate = vi.fn();
  const view = renderHook(() => useAssistant({ role, userId: 'me', navigate, logout: vi.fn(), markAllNotificationsRead: vi.fn() }));
  const say = async (text) => {
    let reply;
    await act(async () => { reply = await view.result.current.send(text); });
    return reply;
  };
  return { say, navigate };
}

beforeEach(() => { vi.clearAllMocks(); apiClient.post.mockReset(); });

describe('spoken timetable details', () => {
  it('reads times, standard slots and whole slots', () => {
    expect(parseTimes('8:30 to 10')).toEqual(['08:30', '10:00']);
    expect(parseTimes('from 2pm - 3:30pm')).toEqual(['14:00', '15:30']);
    expect(parseTimes('1 to 2:30')).toEqual(['13:00', '14:30']);
    expect(parseTimes('the second slot')).toEqual(['10:15', '11:45']);
    expect(parseTimes('10 to 9')).toBeNull();
    expect(parseSlot('Lecture group 1 on Sunday 8:30 to 10:00 in H13 for 120 students')).toEqual({
      componentType: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', location: 'H13', capacity: 120,
    });
    expect(parseSlot('tut 4 tuesday third slot room C7.301 capacity 25')).toMatchObject({ componentType: 'tutorial', groupNumber: '4', day: 'Tuesday', startTime: '12:00', location: 'C7.301', capacity: 25 });
  });
});

describe('planning algorithms', () => {
  it('drafts a plan that respects seasons, prerequisites and hour limits', () => {
    const terms = [
      { season: 'Winter', academicYear: '2026/2027', creditLimit: 8 },
      { season: 'Spring', academicYear: '2026/2027', creditLimit: 8 },
    ];
    const remaining = [
      { id: 'b', code: 'B', creditHours: 4, allowedSeasons: ['Winter', 'Spring'], prerequisites: ['a'], recommendedSemester: 5 },
      { id: 'a', code: 'A', creditHours: 4, allowedSeasons: ['Winter'], prerequisites: [], recommendedSemester: 4 },
      { id: 'c', code: 'C', creditHours: 4, allowedSeasons: ['Spring'], prerequisites: [], recommendedSemester: 6 },
      { id: 'd', code: 'D', creditHours: 6, allowedSeasons: ['Winter'], prerequisites: [], recommendedSemester: 7 },
    ];
    const { terms: planned, unplaced } = draftPlan(terms, remaining);
    expect(planned.map((t) => t.courses.map((c) => c.code))).toEqual([['A'], ['B', 'C']]);
    expect(unplaced.map((c) => c.code)).toEqual(['D']);
  });

  it('builds a study group with lecture N, a shared tutorial of that lecture, and clash-free labs', () => {
    const slot = (id, componentType, groupNumber, day, startTime, endTime) => ({ _id: id, componentType, groupNumber, day, startTime, endTime });
    const offerings = [
      { _id: 'o1', course: { code: 'CSEN 301' }, slots: [
        slot('l1', 'lecture', '1', 'Sunday', '08:30', '10:00'), slot('l2', 'lecture', '2', 'Sunday', '10:15', '11:45'),
        slot('t1', 'tutorial', '1', 'Monday', '08:30', '10:00'), slot('t2', 'tutorial', '2', 'Monday', '10:15', '11:45'),
        slot('t3', 'tutorial', '3', 'Monday', '12:00', '13:30'), slot('t4', 'tutorial', '4', 'Tuesday', '08:30', '10:00'),
        slot('b1', 'lab', '1', 'Monday', '10:15', '11:45'), slot('b2', 'lab', '2', 'Wednesday', '08:30', '10:00'),
      ] },
      { _id: 'o2', course: { code: 'MATH 301' }, slots: [
        slot('m2', 'lecture', '2', 'Sunday', '12:00', '13:30'),
        slot('mt3', 'tutorial', '3', 'Thursday', '08:30', '10:00'), slot('mt4', 'tutorial', '4', 'Monday', '12:00', '13:30'),
      ] },
      { _id: 'o3', course: { code: 'PHYS 301' }, slots: [slot('p1', 'lecture', '1', 'Saturday', '08:30', '10:00')] },
    ];
    const built = buildGroup(offerings, 2);
    expect(built.summary).toEqual(['CSEN 301 L2 T3 Lab 1', 'MATH 301 L2 T3']);
    expect(built.skipped).toEqual(['PHYS 301']);
    expect(built.courses).toEqual([{ offering: 'o1', slots: ['l2', 't3', 'b1'] }, { offering: 'o2', slots: ['m2', 'mt3'] }]);
  });
});

describe('builder conversations', () => {
  it('creates an offering from spoken slots, re-asking for missing details', async () => {
    courseService.getCourses.mockResolvedValue({ data: [CSEN] });
    termService.getTerms.mockResolvedValue({ data: [TERM] });
    offeringService.createOffering.mockResolvedValue({});
    const { say } = setup(ROLES.ADMINISTRATOR);
    expect(await say('create an offering of CSEN 301 in spring 2026/2027')).toMatch(/first slot/i);
    expect(await say('lecture group 1 Sunday 8:30 to 10')).toMatch(/still need the room, the number of seats/i);
    expect(await say('in H13 for 120 students')).toMatch(/added lecture group 1, Sunday 08:30-10:00, H13, 120 seats/i);
    expect(await say('tutorial group 2 monday second slot in C7.301 for 25')).toMatch(/added tutorial group 2/i);
    expect(await say('no more')).toMatch(/create the CSEN 301 offering in Spring 2026\/2027 with 2 slots/i);
    await say('yes');
    expect(offeringService.createOffering).toHaveBeenCalledWith({
      course: 'c1', term: 't1', academicYear: '2026/2027', published: false,
      slots: [
        { componentType: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', location: 'H13', capacity: 120 },
        { componentType: 'tutorial', groupNumber: '2', day: 'Monday', startTime: '10:15', endTime: '11:45', location: 'C7.301', capacity: 25 },
      ],
    });
  });

  it('moves an offering slot to another day', async () => {
    offeringService.getOfferings.mockResolvedValue([{ _id: 'o1', course: CSEN, term: TERM, slots: [
      { _id: 's1', componentType: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', location: 'H13', capacity: 120 },
      { _id: 's2', componentType: 'lab', groupNumber: '1', day: 'Monday', startTime: '08:30', endTime: '10:00', location: 'C6', capacity: 20 },
    ] }]);
    const { say } = setup(ROLES.ADMINISTRATOR);
    expect(await say('move the CSEN 301 lecture slot')).toMatch(/which slot/i);
    expect(await say('1')).toMatch(/what should i change/i);
    expect(await say('day')).toMatch(/what should it be/i);
    expect(await say('Wednesday')).toMatch(/change the day of CSEN 301 lecture group 1.* to Wednesday/i);
    await say('yes');
    expect(offeringService.updateSlot).toHaveBeenCalledWith('o1', 's1', { day: 'Wednesday' });
  });

  it('drafts and saves a graduation plan for a student', async () => {
    apiClient.get.mockResolvedValue({ data: { data: { students: [{ id: 'p1', studentId: '49-10005', fullName: 'Ahmed Ali' }] } } });
    getStudentGraduationStatus.mockResolvedValue({ data: {
      nextTerms: [{ season: 'Winter', academicYear: '2026/2027', creditLimit: 21 }],
      remainingCourses: [{ id: 'c1', code: 'CSEN 301', creditHours: 4, allowedSeasons: ['Winter'], prerequisites: [] }],
    } });
    createGraduationPlan.mockResolvedValue({ data: { plan: { id: 'plan1' } } });
    const { say, navigate } = setup(ROLES.ADVISOR);
    expect(await say('create a graduation plan for 49-10005')).toMatch(/Winter 2026\/2027 \(4\/21 h\): CSEN 301/);
    await say('yes');
    expect(createGraduationPlan).toHaveBeenCalledWith({
      studentId: '49-10005', terms: [{ season: 'Winter', academicYear: '2026/2027' }],
      assignments: [{ courseId: 'c1', season: 'Winter', academicYear: '2026/2027' }],
    });
    expect(navigate).toHaveBeenLastCalledWith('/graduation/plan1');
  });

  it('builds a standard schedule group from the offered slots', async () => {
    getTemplateOptions.mockImplementation(async (term) => (term
      ? { offerings: [{ _id: 'o1', course: { code: 'CSEN 301' }, slots: [{ _id: 'l1', componentType: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00' }] }] }
      : { terms: [TERM] }));
    createTemplate.mockResolvedValue({});
    const { say } = setup(ROLES.COORDINATOR);
    expect(await say('create group 1 for CS semester 3 in spring 2026/2027')).toMatch(/CS semester 3, group 1 in Spring 2026\/2027 with:\n• CSEN 301 L1/);
    await say('yes');
    expect(createTemplate).toHaveBeenCalledWith({ term: 't1', major: 'CS', semester: 3, groupNumber: 1, courses: [{ offering: 'o1', slots: ['l1'] }] });
  });
});
