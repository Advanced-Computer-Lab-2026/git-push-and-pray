import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ROLES } from '../../../constants/roles';
import { peerTutorApi } from '../../../services/peerTutorService';
import { apiClient } from '../../../services/apiClient';
import { addAdvisor } from '../../../services/advisorService';
import { getSwapGroups } from '../../../services/scheduleService';
import { submitSwapRequest } from '../../../services/swapService';
import { listAllExitExams, rejectExitExam } from '../../../services/graduationService';
import { getApprovedExtraHoursRequests } from '../../../services/extraHoursRequestService';
import { chooseExtraHoursPaymentOption } from '../../../services/extraHoursPaymentChoiceService';
import { payApprovedExtraHoursNow } from '../../../services/extraHoursPaymentNowService';
import { ACTIONS, catalogFor } from './actionCatalog';
import { extractCourseCode, extractNumber, isNo, isYes, matchAction, matchPage, pickOption } from './commandParser';
import { useAssistant } from './useAssistant';

vi.mock('../../../services/apiClient', () => ({ apiClient: { post: vi.fn() }, default: { post: vi.fn() } }));
vi.mock('../../../services/peerTutorService', () => ({
  peerTutorApi: {
    searchAllCourses: vi.fn(), searchCourses: vi.fn(), checkEligibility: vi.fn(), applyAsTutor: vi.fn(),
    courseTutors: vi.fn(), requestPairing: vi.fn(), pairings: vi.fn(), decidePairings: vi.fn(),
    tutorProfiles: vi.fn(), decideTutors: vi.fn(), savePolicy: vi.fn(), getResults: vi.fn(), sendMessage: vi.fn(),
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
vi.mock('../../../services/extraHoursPaymentChoiceService', () => ({ chooseExtraHoursPaymentOption: vi.fn() }));
vi.mock('../../../services/extraHoursPaymentNowService', () => ({ payApprovedExtraHoursNow: vi.fn() }));
vi.mock('../../../services/extraHoursWithdrawService', () => ({ getAdvisorExtraHoursRequests: vi.fn(), withdrawExtraHoursRequest: vi.fn() }));

const CSEN = { _id: 'c1', code: 'CSEN 301', name: 'Data Structures' };

function setup(role) {
  const navigate = vi.fn();
  const view = renderHook(() => useAssistant({ role, userId: 'me', navigate, logout: vi.fn(), markAllNotificationsRead: vi.fn() }));
  const say = async (text) => {
    let reply;
    await act(async () => { reply = await view.result.current.send(text); });
    return reply;
  };
  return { view, say, navigate };
}

beforeEach(() => vi.clearAllMocks());

describe('command parser', () => {
  it('understands confirmations, codes, numbers, options and pages', () => {
    expect(isYes('Yes, do it')).toBe(true);
    expect(isNo('cancel that')).toBe(true);
    expect(extractCourseCode('tutor for csen301 please')).toBe('CSEN 301');
    expect(extractNumber('set it to one hundred twenty or 120')).toBe(120);
    expect(pickOption('the second one', [{ label: 'A' }, { label: 'B' }])).toEqual({ label: 'B' });
    expect(pickOption('Nada', [{ label: 'Nada Elbeheiry' }, { label: 'Omar Hamed' }])).toEqual({ label: 'Nada Elbeheiry' });
    expect(matchPage('open my wallet', [{ to: '/wallet', label: 'My Wallet' }, { to: '/transcript', label: 'Transcript' }]).to).toBe('/wallet');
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
    apiClient.post.mockResolvedValue({ data: { data: { available: false, actionId: null, params: {} } } });
    expect(await student.say('add advisor x@guc.edu.eg')).toMatch(/did not understand/i);

    const coordinator = setup(ROLES.COORDINATOR);
    expect(await coordinator.say('add an advisor')).toMatch(/GUC email/i);
    expect(await coordinator.say('someone@gmail.com')).toMatch(/GUC email/i);
    expect(await coordinator.say('new.advisor@guc.edu.eg')).toMatch(/add new.advisor@guc.edu.eg to the advising system/i);
    expect(await coordinator.say('yes')).toBe('Advisor added.');
  });

  it('opens pages directly and falls back to the server model for unusual phrasing', async () => {
    const { say, navigate } = setup(ROLES.ADVISING_STUDENT);
    expect(await say('take me to my transcript')).toBe('Opening Transcript.');
    expect(navigate).toHaveBeenCalledWith('/transcript');

    apiClient.post.mockResolvedValue({ data: { data: { available: true, actionId: 'open_page', params: { to: '/wallet' } } } });
    expect(await say('where do my funds stand')).toBe('Opening My Wallet.');
    expect(apiClient.post).toHaveBeenCalledWith('/assistant/interpret', expect.objectContaining({ message: 'where do my funds stand' }));
  });

  it('covers every role, and each example phrase triggers its own action', () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length);
    const clashes = [];
    for (const role of Object.values(ROLES)) {
      const { actions } = catalogFor(role);
      expect(actions.length).toBeGreaterThan(3);
      for (const action of actions) {
        for (const example of action.examples) {
          const matched = matchAction(example, actions)?.id;
          if (matched !== action.id) clashes.push(`${role}: "${example}" -> ${matched}, expected ${action.id}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it('lists what it can do for the user\'s role only', async () => {
    const { say } = setup(ROLES.NORMAL_STUDENT);
    const reply = await say('what can you do?');
    expect(reply).toMatch(/swap/i);
    expect(reply).not.toMatch(/advisor@guc|tutor|extra hours/i);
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
});
