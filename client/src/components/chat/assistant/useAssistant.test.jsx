import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ROLES } from '../../../constants/roles';
import { peerTutorApi } from '../../../services/peerTutorService';
import { apiClient } from '../../../services/apiClient';
import { setActiveAnalyticsFilters } from '../../../services/analyticsService';
import { addAdvisor } from '../../../services/advisorService';
import { getSwapGroups } from '../../../services/scheduleService';
import { submitSwapRequest } from '../../../services/swapService';
import { listAllExitExams, rejectExitExam } from '../../../services/graduationService';
import { notificationService } from '../../../services/notificationService';
import { decideExtraHoursRequest, getApprovedExtraHoursRequests, getCoordinatorExtraHoursRequests } from '../../../services/extraHoursRequestService';
import { getMySchedulingPreferences, listPreferenceTerms, saveMySchedulingPreferences } from '../../../services/studentSchedulingPreferenceService';
import { chooseExtraHoursPaymentOption } from '../../../services/extraHoursPaymentChoiceService';
import { payApprovedExtraHoursNow } from '../../../services/extraHoursPaymentNowService';
import { ACTIONS, catalogFor } from './actionCatalog';
import { extractCourseCode, extractNumber, isNo, isYes, matchAction, matchPage, pickOption } from './commandParser';
import { useAssistant } from './useAssistant';

vi.mock('../../../services/apiClient', () => ({ apiClient: { post: vi.fn(), get: vi.fn() }, default: { post: vi.fn() } }));
vi.mock('../../../services/peerTutorService', () => ({
  peerTutorApi: {
    searchAllCourses: vi.fn(), searchCourses: vi.fn(), checkEligibility: vi.fn(), applyAsTutor: vi.fn(),
    courseTutors: vi.fn(), requestPairing: vi.fn(), pairings: vi.fn(), decidePairings: vi.fn(),
    tutorProfiles: vi.fn(), decideTutors: vi.fn(), savePolicy: vi.fn(), getResults: vi.fn(), sendMessage: vi.fn(),
    getPolicy: vi.fn(), suggestedTimes: vi.fn(), scheduleSession: vi.fn(), sessions: vi.fn(), confirmSession: vi.fn(),
    messages: vi.fn(), setRewardType: vi.fn(), uploadMaterial: vi.fn(), materials: vi.fn(), generateTest: vi.fn(),
    tests: vi.fn(), test: vi.fn(), approveTest: vi.fn(), submitAttempt: vi.fn(), myAttempts: vi.fn(), report: vi.fn(),
  },
}));
vi.mock('../../../services/advisorService', () => ({
  addAdvisor: vi.fn(), removeAdvisor: vi.fn(), isGucEmail: (e) => /@(?:[a-z0-9-]+\.)*guc\.edu\.eg$/i.test(e || ''),
}));
vi.mock('../../../services/notificationService', () => ({ notificationService: { getNotifications: vi.fn() } }));
vi.mock('../../../services/swapService', () => ({
  listMySwapRequests: vi.fn(), withdrawSwapRequest: vi.fn(), submitSwapRequest: vi.fn(), listOpenSwapRequests: vi.fn(), completeSwapRequest: vi.fn(),
}));
vi.mock('../../../services/scheduleService', () => ({ getSwapGroups: vi.fn(), downloadProcessedSchedulePdf: vi.fn() }));
vi.mock('../../../services/graduationService', () => ({
  listAllExitExams: vi.fn(), approveExitExam: vi.fn(), rejectExitExam: vi.fn(),
  listGraduationPlans: vi.fn(), submitGraduationPlan: vi.fn(), deleteGraduationPlan: vi.fn(),
}));
vi.mock('../../../services/extraHoursRequestService', () => ({
  getApprovedExtraHoursRequests: vi.fn(), getCoordinatorExtraHoursRequests: vi.fn(), decideExtraHoursRequest: vi.fn(),
}));
vi.mock('../../../services/studentSchedulingPreferenceService', () => ({
  listPreferenceTerms: vi.fn(), getMySchedulingPreferences: vi.fn(), saveMySchedulingPreferences: vi.fn(),
}));
vi.mock('../../../services/extraHoursPaymentChoiceService', () => ({ chooseExtraHoursPaymentOption: vi.fn() }));
vi.mock('../../../services/extraHoursPaymentNowService', () => ({ payApprovedExtraHoursNow: vi.fn() }));
vi.mock('../../../services/extraHoursWithdrawService', () => ({ getAdvisorExtraHoursRequests: vi.fn(), withdrawExtraHoursRequest: vi.fn() }));

const CSEN = { _id: 'c1', code: 'CSEN 301', name: 'Data Structures' };

function setup(role) {
  const navigate = vi.fn();
  const markAllNotificationsRead = vi.fn();
  const view = renderHook(() => useAssistant({ role, userId: 'me', navigate, logout: vi.fn(), markAllNotificationsRead }));
  const say = async (text) => {
    let reply;
    await act(async () => { reply = await view.result.current.send(text); });
    return reply;
  };
  return { view, say, navigate, markAllNotificationsRead };
}

beforeEach(() => {
  vi.clearAllMocks();
  apiClient.post.mockReset();
  setActiveAnalyticsFilters({});
});

describe('command parser', () => {
  it('understands confirmations, codes, numbers, options and pages', () => {
    expect(isYes('Yes, do it')).toBe(true);
    expect(isYes('yes but change the tutor')).toBe(false);
    expect(extractCourseCode('C S E N three oh one')).toBe('CSEN 301');
    expect(isNo('cancel that')).toBe(true);
    expect(extractCourseCode('tutor for csen301 please')).toBe('CSEN 301');
    expect(extractNumber('set it to one hundred twenty or 120')).toBe(120);
    expect(extractNumber('one hundred and twenty')).toBe(120);
    expect(extractNumber('two point five')).toBe(2.5);
    expect(pickOption('the second one', [{ label: 'A' }, { label: 'B' }])).toEqual({ label: 'B' });
    expect(pickOption('Nada', [{ label: 'Nada Elbeheiry' }, { label: 'Omar Hamed' }])).toEqual({ label: 'Nada Elbeheiry' });
    expect(matchPage('open my wallet', [{ to: '/wallet', label: 'My Wallet' }, { to: '/transcript', label: 'Transcript' }]).to).toBe('/wallet');
    expect(matchPage('could you open up the dashboard', [{ to: '/dashboard', label: 'Dashboard' }]).to).toBe('/dashboard');
    expect(matchPage('open the Auto-Builder schedule for 49-10005', [{ to: '/templates', label: 'Schedule Templates' }])).toBeNull();
    expect(matchAction('change schedule', [
      { id: 'one', match: [['change'], ['schedule']] },
      { id: 'two', match: [['change'], ['schedule']] },
    ])).toBeNull();
    expect(matchAction('copy offerings', [
      { id: 'create', match: [['offer'], ['offering']] },
      { id: 'copy', match: [['copy'], ['offerings']] },
    ])?.id).toBe('copy');
    expect(matchPage('open records', [{ to: '/one', label: 'Records' }, { to: '/two', label: 'Records' }])).toBeNull();
  });
});

describe('"Do it for me" assistant', () => {
  it('asks for missing information, then confirms before acting', async () => {
    peerTutorApi.searchAllCourses.mockResolvedValue({ items: [CSEN] });
    peerTutorApi.checkEligibility.mockResolvedValue({ eligible: true, reasons: [] });
    peerTutorApi.applyAsTutor.mockResolvedValue({});
    const { say, navigate } = setup(ROLES.ADVISING_STUDENT);

    expect(await say('I want to become a tutor')).toMatch(/which course/i);
    expect(await say('CSEN 301')).toMatch(/send your application to tutor CSEN 301\?/i);
    expect(peerTutorApi.applyAsTutor).not.toHaveBeenCalled();
    expect(await say('yes')).toMatch(/application sent/i);
    expect(peerTutorApi.applyAsTutor).toHaveBeenCalledWith('c1');
    expect(navigate).toHaveBeenCalledWith('/peer-tutor');
  });

  it('explains why a task cannot be done instead of doing it', async () => {
    peerTutorApi.searchAllCourses.mockResolvedValue({ items: [CSEN] });
    peerTutorApi.checkEligibility.mockResolvedValue({ eligible: false, reasons: ['GPA 3.3 does not meet the required 2.'] });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('apply as a tutor for CSEN 301')).toMatch(/not eligible.*GPA 3.3/i);
    expect(peerTutorApi.applyAsTutor).not.toHaveBeenCalled();
  });

  it('lets the user pick from options and cancels on "no"', async () => {
    peerTutorApi.searchCourses.mockResolvedValue({ items: [CSEN] });
    peerTutorApi.courseTutors.mockResolvedValue({ items: [{ tutor: { _id: 't1', fullName: 'Nada E' }, rating: 5 }, { tutor: { _id: 't2', fullName: 'Omar H' } }] });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('find me a tutor for csen 301')).toMatch(/which one/i);
    expect(await say('2')).toMatch(/request Omar H as your CSEN 301 tutor/i);
    expect(await say('no')).toMatch(/cancelled/i);
    expect(peerTutorApi.requestPairing).not.toHaveBeenCalled();
  });

  it('asks a follow-up only when needed (reward type for approvals)', async () => {
    peerTutorApi.pairings.mockResolvedValue({ items: [{ _id: 'p1', tutor: { fullName: 'A' }, tutee: { fullName: 'B' }, course: CSEN }] });
    peerTutorApi.decidePairings.mockResolvedValue({ updated: 1 });
    const { say } = setup(ROLES.ADVISOR);
    expect(await say('approve all pairing requests')).toMatch(/wallet credit or an extra-hours voucher/i);
    expect(await say('wallet')).toMatch(/approve 1 pairing with wallet credit/i);
    await say('yes');
    expect(peerTutorApi.decidePairings).toHaveBeenCalledWith(['p1'], 'approved', 'wallet');
  });

  it('only offers actions of the user\'s own role and re-asks for invalid input', async () => {
    addAdvisor.mockResolvedValue({ message: 'Advisor added.' });
    const student = setup(ROLES.ADVISING_STUDENT);
    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: null, params: {} } } });
    const refused = await student.say('add advisor x@guc.edu.eg');
    expect(refused).toMatch(/did not understand|did you mean/i);
    expect(refused).not.toMatch(/add an advisor|GUC email/i);
    await student.say('cancel');

    const coordinator = setup(ROLES.COORDINATOR);
    expect(await coordinator.say('add an advisor')).toMatch(/GUC email/i);
    expect(await coordinator.say('someone@gmail.com')).toMatch(/GUC email/i);
    expect(await coordinator.say('new.advisor@guc.edu.eg')).toMatch(/add new.advisor@guc.edu.eg to the advising system/i);
    expect(await coordinator.say('yes')).toBe('Advisor added.');
  });

  it('opens pages directly and falls back to the server model for unusual phrasing', async () => {
    const { say, navigate } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('could you open up my transcript')).toBe('Opening Transcript.');
    expect(navigate).toHaveBeenCalledWith('/transcript');
    expect(apiClient.post).not.toHaveBeenCalled();

    expect(await say('open my dashboard')).toBe('Opening Dashboard.');
    expect(navigate).toHaveBeenLastCalledWith('/dashboard');
    expect(apiClient.post).not.toHaveBeenCalled();

    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: 'open_page', params: { to: '/wallet' } } } });
    expect(await say('where do my funds stand')).toBe('Opening My Wallet.');
    expect(apiClient.post).toHaveBeenCalledWith('/assistant/interpret', expect.objectContaining({ message: 'where do my funds stand' }), { timeout: 30000 });
  });

  it('opens every role-visible page without waiting for the model', async () => {
    for (const role of Object.values(ROLES)) {
      const { say, navigate } = setup(role);
      for (const page of catalogFor(role).pages) {
        expect(await say(`open ${page.label}`)).toBe(`Opening ${page.label}.`);
        expect(navigate).toHaveBeenLastCalledWith(page.to);
      }
    }
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it('uses the LLM for a supported command when available', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: [] });
    apiClient.post.mockResolvedValue({ data: { data: { available: true, model: 'hosted', actionId: 'read_notifications', params: {} } } });
    const { say, view } = setup(ROLES.NORMAL_STUDENT);
    expect(await say('Do I have any notifications?')).toMatch(/no unread notifications/i);
    expect(apiClient.post).toHaveBeenCalledWith('/assistant/interpret', expect.objectContaining({ message: 'Do I have any notifications?' }), { timeout: 30000 });
    expect(view.result.current.messages.at(-1)).toMatchObject({ ai: true });
  });

  it('runs a supported role action when the LLM endpoint is unavailable', async () => {
    apiClient.post.mockRejectedValue(new Error('LLM is offline'));
    const { say, markAllNotificationsRead } = setup(ROLES.NORMAL_STUDENT);
    expect(await say('Mark all my notifications as read')).toMatch(/mark all your notifications as read/i);
    expect(apiClient.post).toHaveBeenCalledOnce();
    expect(await say('yes')).toBe('Done. All your notifications are marked as read.');
    expect(markAllNotificationsRead).toHaveBeenCalledOnce();
    expect(apiClient.post).toHaveBeenCalledOnce();
  });

  it('answers analytics questions, reads risk summaries and opens a student schedule in Auto-Builder', async () => {
    expect(catalogFor(ROLES.COORDINATOR).actions.map((action) => action.id)).toContain('read_capacity_analytics');
    expect(catalogFor(ROLES.ADVISOR).actions.map((action) => action.id)).toContain('read_risk_radar_summary');
    expect(catalogFor(ROLES.NORMAL_STUDENT).actions.map((action) => action.id)).not.toContain('read_risk_radar_summary');
    expect(catalogFor(ROLES.NORMAL_STUDENT).actions.map((action) => action.id)).not.toContain('read_capacity_analytics');

    apiClient.post.mockImplementation(async (path) => {
      if (path === '/assistant/analytics') {
        return { data: { success: true, data: {
          answer: 'CSEN 301 has a shortage of 12 seats.',
          term: { season: 'Spring', academicYear: '2026/2027' },
          model: 'hosted',
        } } };
      }
      throw new Error('The assistant interpretation model is unavailable.');
    });
    apiClient.get.mockImplementation(async (path) => {
      if (path === '/risk/summary') {
        return { data: { success: true, data: {
          totalStudents: 8,
          byLevel: { Critical: 1, High: 2, Medium: 3, Low: 2 },
          newlyCriticalThisWeekCount: 1,
        } } };
      }
      if (path === '/students') {
        return { data: { data: [{ id: 'profile-1', userId: 'user-1', studentId: '49-10005', fullName: 'Ahmed Ali' }] } };
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const coordinator = setup(ROLES.COORDINATOR);
    setActiveAnalyticsFilters({ termId: 't1', building: 'C7' });
    expect(await coordinator.say('Which courses have the biggest seat shortages?')).toMatch(/CSEN 301 has a shortage of 12 seats.*Spring 2026\/2027/i);
    expect(coordinator.view.result.current.messages.at(-1)).toMatchObject({ ai: true });
    expect(apiClient.post).toHaveBeenCalledWith('/assistant/analytics', {
      question: 'Which courses have the biggest seat shortages?',
      filters: { termId: 't1', building: 'C7' },
    });
    expect(await coordinator.say('Summarize students on the Risk Radar')).toMatch(/8 advising students.*1 critical.*2 high.*1 became critical/i);
    expect(await coordinator.say('Open the Auto-Builder schedule for 49-10005')).toMatch(/Ahmed Ali \(49-10005\)/);
    expect(coordinator.navigate).toHaveBeenCalledWith('/auto-builder/user-1');

    const advisor = setup(ROLES.ADVISOR);
    expect(await advisor.say('Summarize students on the Risk Radar')).toMatch(/Risk Radar/);
    expect(apiClient.get).toHaveBeenLastCalledWith('/risk/summary', { params: { advisorId: 'me' } });
  });

  it('uses Risk Radar evidence for a named student and remembers the ID for a follow-up', async () => {
    window.history.pushState({}, '', '/risk-radar');
    try {
      const { say } = setup(ROLES.COORDINATOR);
      apiClient.post.mockResolvedValue({ data: { data: { reply: 'Sample student has a GPA of 3.1.', studentId: '49-10005' } } });
      await say('What is the GPA for Sample Student?');
      expect(apiClient.post).toHaveBeenLastCalledWith('/assistant/risk', { question: 'What is the GPA for Sample Student?', filters: {} });
      await say('What is their score?');
      expect(apiClient.post).toHaveBeenLastCalledWith('/assistant/risk', { question: 'What is their score?', filters: { search: '49-10005' } });
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('covers every role, and each example phrase triggers its own action', () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length);
    const clashes = [];
    const inaccessiblePages = [];
    for (const role of Object.values(ROLES)) {
      const { actions, pages } = catalogFor(role);
      expect(actions.length).toBeGreaterThan(3);
      for (const action of actions) {
        for (const example of action.examples) {
          const matched = matchAction(example, actions)?.id;
          if (matched !== action.id) clashes.push(`${role}: "${example}" -> ${matched}, expected ${action.id}`);
        }
      }
      for (const page of pages) {
        const matched = matchPage(`open ${page.label}`, pages)?.to;
        if (matched !== page.to) inaccessiblePages.push(`${role}: "${page.label}" -> ${matched}, expected ${page.to}`);
      }
    }
    expect(clashes).toEqual([]);
    expect(inaccessiblePages).toEqual([]);
  });

  it('lists what it can do for the user\'s role only', async () => {
    const { say, view } = setup(ROLES.NORMAL_STUDENT);
    await say('what can you do?');
    const commands = view.result.current.messages.at(-1).commands;
    expect(commands.some(({ description }) => /swap/i.test(description))).toBe(true);
    expect(commands.some(({ description }) => /advisor@guc|extra hours/i.test(description))).toBe(false);
    // Peer tutoring is open to normal students too.
    expect(commands.some(({ description, category }) => /tutor/i.test(description) && category === 'Peer tutoring')).toBe(true);
    expect(commands).toContainEqual({ example: 'Open My Schedule', description: 'Open My Schedule', category: 'Go to a page' });
    expect(commands.find(({ description }) => /swap/i.test(description)).category).toBe('Schedule & classes');
    expect(commands.some(({ description }) => /capacity analytics|risk radar/i.test(description))).toBe(false);
  });

  it('lets a normal student post a swap request after confirming', async () => {
    getSwapGroups.mockResolvedValue({ success: true, data: { eligibleGroups: [{ groupNumber: '7' }, { groupNumber: '9' }] } });
    submitSwapRequest.mockResolvedValue({ success: true });
    const { say } = setup(ROLES.NORMAL_STUDENT);
    expect(await say('request a swap to group 7')).toMatch(/move into Group 7\?/);
    expect(submitSwapRequest).not.toHaveBeenCalled();
    await say('yes');
    expect(submitSwapRequest).toHaveBeenCalledWith(['7']);
  });

  it('requires a response note for coordinator decisions', async () => {
    listAllExitExams.mockResolvedValue({ data: { requests: [{ id: 'x1', status: 'Pending', student: { fullName: 'Habiba Maher', studentId: '78-71142' }, course: { code: 'EVAL 704' } }] } });
    rejectExitExam.mockResolvedValue({});
    const { say } = setup(ROLES.COORDINATOR);
    expect(await say('reject the exit exam of 78-71142')).toMatch(/response note/i);
    expect(await say('An offering exists next term')).toMatch(/reject the exit exam request of Habiba Maher \(78-71142\): EVAL 704 with the note "An offering exists next term"\?/i);
    await say('yes');
    expect(rejectExitExam).toHaveBeenCalledWith('x1', 'An offering exists next term');
  });

  it('never takes card details: card payments go to the checkout page', async () => {
    getApprovedExtraHoursRequests.mockResolvedValue([{ id: 'r1', status: 'Awaiting Payment Choice', settlementOption: null, totalHours: 3, totalCost: 900, courses: [{ courseCode: 'CSEN 401' }] }]);
    const { say, navigate } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('pay my extra hours by card')).toMatch(/do not take card details/i);
    expect(chooseExtraHoursPaymentOption).toHaveBeenCalledWith('r1', 'pay_now');
    expect(payApprovedExtraHoursNow).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/extra-hours');
  });

  it('runs a practice test one question at a time, then submits the answers', async () => {
    peerTutorApi.tests.mockResolvedValue({ items: [{ _id: 't1', course: CSEN, material: { title: 'Week 5' } }] });
    peerTutorApi.test.mockResolvedValue({ questions: [
      { q: 'What is a heap?', options: ['A tree', 'A list', 'A map', 'A set'], topic: 'Heaps' },
      { q: 'BST search cost?', options: ['O(1)', 'O(log n)', 'O(n^2)', 'O(2^n)'], topic: 'Trees' },
    ] });
    peerTutorApi.myAttempts.mockResolvedValue({ items: [] });
    peerTutorApi.pairings.mockResolvedValue({ items: [] });
    peerTutorApi.submitAttempt.mockResolvedValue({ score: 50 });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('take the practice test')).toMatch(/Pre-test, question 1 of 2 \(Heaps\): What is a heap\?/);
    expect(await say('1')).toMatch(/question 2 of 2/);
    expect(await say('2')).toMatch(/submit your 2 answers for the pre-test/i);
    expect(await say('yes')).toMatch(/scored 50%/);
    expect(peerTutorApi.submitAttempt).toHaveBeenCalledWith('t1', { kind: 'pre', answers: [0, 1], pairingId: undefined });
  });

  it('uses the AI model for unusual wording, normalises its values and labels its replies', async () => {
    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: 'decide_extra_hours', params: { request: '55-10003', decision: 'accept' } } } });
    getCoordinatorExtraHoursRequests.mockResolvedValue([{ id: 'r1', studentId: '55-10003', student: { fullName: 'Omar Khaled', studentId: '55-10003' }, coordinatorDecision: 'Pending', totalHours: 4 }]);
    decideExtraHoursRequest.mockResolvedValue({});
    const { say, view } = setup(ROLES.COORDINATOR);
    expect(await say('give the go-ahead to 55-10003 for their bonus credit')).toMatch(/response note.*skip/i);
    expect(view.result.current.messages.at(-1).ai).toBe(true);
    expect(view.result.current.messages.some((m) => m.thinking)).toBe(false);
    expect(await say('skip')).toMatch(/approve the extra-hours request of Omar Khaled \(55-10003\)/i);
    await say('yes');
    expect(decideExtraHoursRequest).toHaveBeenCalledWith('r1', { decision: 'Approved', responseNote: '' });
  });

  it('says so when the AI model cannot be reached', async () => {
    apiClient.post.mockResolvedValue({ data: { data: { available: false, actionId: null, params: {} } } });
    const { say } = setup(ROLES.ADVISOR);
    expect(await say('do the thing with the stuff')).toMatch(/could not reach the AI model/i);
  });

  it('adds a scheduling preference from a spoken sentence', async () => {
    listPreferenceTerms.mockResolvedValue({ data: [{ _id: 'term1', season: 'Spring', academicYear: '2026/2027', isOpen: true }] });
    getMySchedulingPreferences.mockResolvedValue({ data: { preferences: [] } });
    saveMySchedulingPreferences.mockResolvedValue({});
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('I want Sundays and Mondays off')).toMatch(/which days do you prefer/i);
    expect(await say('none')).toMatch(/priority 1: days off: Sunday, Monday/i);
    await say('yes');
    expect(saveMySchedulingPreferences).toHaveBeenCalledWith('term1', [expect.objectContaining({ priority: 1, desiredDaysOff: ['Sunday', 'Monday'], preferredDays: [] })]);
  });
});

describe('student directory commands', () => {
  const records = [
    { id: 'a', studentId: '49-10005', fullName: 'Ahmed Ali', currentSemester: 4, major: 'CS', studentType: 'Advising Student' },
    { id: 'b', studentId: '49-10006', fullName: 'Ahmed Noor', currentSemester: 2, major: 'MET', studentType: 'Normal Student' },
  ];

  it('combines search and filters, then asks which student to open', async () => {
    apiClient.get.mockResolvedValue({ data: { data: records } });
    const { say, navigate } = setup(ROLES.COORDINATOR);
    await say('find advising students named Ahmed in CS semester 4');
    const url = new URL(navigate.mock.lastCall[0], 'https://local.test');
    expect(url.pathname).toBe('/students');
    expect(Object.fromEntries(url.searchParams)).toEqual({ studentType: 'Advising Student', major: 'CS', currentSemester: '4', q: 'Ahmed' });
    expect(await say('Open student details for Ahmed')).toMatch(/which student/i);
    await say('second');
    expect(navigate).toHaveBeenLastCalledWith('/students?details=b');
  });

  it('uses advisor options and the advisor-only detail route', async () => {
    apiClient.get.mockResolvedValueOnce({ data: { data: { advisors: [], majors: ['CS'], scheduleStatuses: [], pendingRequestTypes: [], advisingReasons: [] } } });
    const { say, navigate } = setup(ROLES.ADVISOR);
    expect(await say('filter students by major')).toMatch(/which major/i);
    await say('CS');
    expect(navigate).toHaveBeenLastCalledWith('/advisor/students?major=CS');
    apiClient.get.mockResolvedValueOnce({ data: { data: { students: [records[0]] } } });
    await say('open student details for 49 dash 10005');
    expect(navigate).toHaveBeenLastCalledWith('/advisor/students/49-10005');
    for (const role of [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]) {
      expect(catalogFor(role).actions.some((action) => ['open_student_details', 'search_students'].includes(action.id))).toBe(false);
    }
  });

  it('reports search results with open buttons and understands natural ways to name a student', async () => {
    apiClient.get.mockResolvedValue({ data: { data: records } });
    const { view, say, navigate } = setup(ROLES.COORDINATOR);
    const reply = await say('look for Ahmed');
    expect(reply).toMatch(/found 2 students \(matching "Ahmed"\)/i);
    expect(reply).toMatch(/1\. Ahmed Ali \(49-10005\), CS, semester 4/);
    expect(view.result.current.messages.at(-1).suggestions[1]).toEqual({ label: 'Open Ahmed Noor', command: 'open student 49-10006' });
    expect(navigate).toHaveBeenLastCalledWith('/students?q=Ahmed');

    await say("show me Ahmed Noor's profile");
    expect(navigate).toHaveBeenLastCalledWith('/students?details=b');
    await say('who is 49-10005');
    expect(navigate).toHaveBeenLastCalledWith('/students/a');
    expect(await say('find students named Zed')).toMatch(/no students match/i);
    await say('clear the filters');
    expect(navigate).toHaveBeenLastCalledWith('/students');
    await say('open Ahmed Ali');
    expect(navigate).toHaveBeenLastCalledWith('/students/a');
    expect(await say('look for students named Noor')).toMatch(/found 1 student \(matching "Noor"\)/i);
  });
});

describe('clarification', () => {
  it('offers the model\'s candidate tasks, reads them out, and runs the one picked', async () => {
    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: null, params: {}, candidates: ['request_tutor', 'apply_as_tutor'], question: 'Do you want to find a tutor or become one?' } } });
    peerTutorApi.searchCourses.mockResolvedValue({ items: [CSEN] });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    const spoken = await say('the tutoring thing');
    expect(spoken).toMatch(/find a tutor or become one\? 1\. .+\. 2\. /i);
    expect(await say('1')).toMatch(/which course/i);
  });

  it('falls back to the closest wording when the model is unreachable, and cancels', async () => {
    apiClient.post.mockRejectedValue(new Error('offline'));
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('the tutoring thing')).toMatch(/not sure what you mean \(the AI model could not be reached\)/i);
    expect(await say('cancel')).toMatch(/cancelled/i);
  });
});

it('checks a model-interpreted page command against visible controls again at confirmation', async () => {
  const workspace = document.createElement('main');
  workspace.id = 'workspace-content';
  const button = document.createElement('button');
  button.textContent = 'Save selection';
  button.getClientRects = () => [{ width: 100, height: 40 }];
  const clicked = vi.fn();
  button.addEventListener('click', clicked);
  workspace.appendChild(button);
  document.body.appendChild(workspace);
  try {
    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: 'operate_page', params: { command: 'press Save selection' } } } });
    const { say } = setup(ROLES.COORDINATOR);
    expect(await say('Keep the choices I just made')).toMatch(/Press "Save selection"/);
    button.disabled = true;
    expect(await say('yes')).toMatch(/page changed/i);
    expect(clicked).not.toHaveBeenCalled();
    button.disabled = false;
    await say('Keep the choices I just made');
    await say('yes');
    expect(clicked).toHaveBeenCalledTimes(1);
    apiClient.post.mockClear();
    expect(await say('fill card number with 4111111111111111')).toMatch(/directly in the website form/);
    expect(apiClient.post).not.toHaveBeenCalled();
  } finally { workspace.remove(); }
});

describe('AI-assisted fallback', () => {
  const routes = (handlers) => apiClient.post.mockImplementation(async (url, body) => ({ data: { data: await handlers[url]?.(body) } }));

  it('asks the model first without waiting, and follows its choice', async () => {
    const bodies = [];
    routes({ '/assistant/interpret': (body) => { bodies.push(body); return { available: true, actionId: 'open_page', params: { to: '/notifications' } }; } });
    const { say, navigate } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('what landed since I last checked?')).toMatch(/opening notifications/i);
    expect(bodies[0]).toMatchObject({ message: 'what landed since I last checked?', wait: false });
    expect(navigate).toHaveBeenCalledWith('/notifications');
  });

  it('falls back to instant phrase rules when the free model is busy', async () => {
    peerTutorApi.searchAllCourses.mockResolvedValue({ items: [CSEN] });
    routes({ '/assistant/interpret': () => ({ available: false, busy: true, retryIn: 30, actionId: null, params: {} }) });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('I want to become a tutor')).toMatch(/which course/i);
    expect(apiClient.post).toHaveBeenCalledOnce();
  });

  it('does not queue a second LLM request when the provider is busy', async () => {
    const waits = [];
    routes({ '/assistant/interpret': (body) => {
      waits.push(body.wait);
      return { available: false, busy: true, retryIn: 20, actionId: null, params: {} };
    } });
    const { view, say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('whatever came in overnight')).toMatch(/could not reach the AI model/i);
    expect(waits).toEqual([false]);
    expect(view.result.current.messages.some((m) => m.thinking)).toBe(false);
  });

  it('lets the model pick an option from a free-form answer, but never sends a student list', async () => {
    peerTutorApi.searchCourses.mockResolvedValue({ items: [CSEN] });
    peerTutorApi.courseTutors.mockResolvedValue({ items: [{ tutor: { _id: 't1', fullName: 'Nada E' }, rating: 5 }, { tutor: { _id: 't2', fullName: 'Omar H' } }] });
    const chosen = [];
    routes({
      '/assistant/interpret': () => ({ available: true, actionId: null, params: {} }),
      '/assistant/choose': (body) => { chosen.push(body); return { available: true, index: 0 }; },
    });
    const { say } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('find me a tutor for csen 301')).toMatch(/which one/i);
    expect(await say('the one with the best rating')).toMatch(/request Nada E .*as your CSEN 301 tutor/i);
    expect(chosen[0]).toMatchObject({ message: 'the one with the best rating', choices: [expect.stringMatching(/Nada E/), expect.stringMatching(/Omar H/)] });

    apiClient.get.mockResolvedValue({ data: { data: [
      { id: 'a', studentId: '49-10005', fullName: 'Ahmed Ali', studentType: 'Normal Student' },
      { id: 'b', studentId: '49-10006', fullName: 'Ahmed Noor', studentType: 'Normal Student' },
    ] } });
    const staff = setup(ROLES.COORDINATOR);
    expect(await staff.say('open student details for Ahmed')).toMatch(/which student/i);
    chosen.length = 0;
    expect(await staff.say('the tall student')).toMatch(/did not catch which one/i);
    expect(chosen).toEqual([]);
  });
});

it('labels replies understood by the local model', async () => {
  apiClient.post.mockResolvedValue({ data: { data: { available: true, model: 'local', actionId: 'open_page', params: { to: '/notifications' } } } });
  const { view, say } = setup(ROLES.ADVISING_STUDENT);
  await say('what has changed since yesterday?');
  expect(view.result.current.messages.at(-1)).toMatchObject({ content: 'Opening Notifications.', ai: 'local' });
});

it('checks a local-model guess before starting it, and drops details the user never said', async () => {
  peerTutorApi.searchAllCourses.mockResolvedValue({ items: [CSEN] });
  peerTutorApi.checkEligibility.mockResolvedValue({ eligible: true, reasons: [] });
  apiClient.post.mockResolvedValue({ data: { data: { available: true, model: 'local', actionId: 'apply_as_tutor', params: { course: 'Course Name' } } } });
  const { say } = setup(ROLES.ADVISING_STUDENT);
  expect(await say('I could teach others')).toMatch(/I think you want to: apply to become.*Is that right\?/i);
  expect(peerTutorApi.searchAllCourses).not.toHaveBeenCalled();
  expect(await say('yes')).toMatch(/which course/i); // the invented "Course Name" was not used
  expect(await say('cancel')).toMatch(/cancelled/i);

  expect(await say('I could teach others')).toMatch(/is that right/i);
  expect(await say('no')).toMatch(/say it another way/i);
});
