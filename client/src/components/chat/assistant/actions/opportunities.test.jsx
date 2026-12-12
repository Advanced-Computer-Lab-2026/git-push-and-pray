import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ROLES } from '../../../../constants/roles';
import { opportunityApi } from '../../../../services/opportunityService';
import { catalogFor } from '../actionCatalog';
import { useAssistant } from '../useAssistant';

vi.mock('../../../../services/opportunityService', () => ({
  opportunityApi: {
    open: vi.fn(),
    mySignups: vi.fn(),
    signUp: vi.fn(),
    optOut: vi.fn(),
    downloadCertificate: vi.fn(),
    all: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    signups: vi.fn(),
    decideCompletions: vi.fn(),
  },
}));

const opportunity = {
  _id: 'op-1',
  title: 'Nursery Tutor',
  department: 'Nursery',
  category: 'tutoring',
  description: 'Support children with reading.',
  startDate: '2027-09-01',
  endDate: '2027-12-20',
  pay: 2500,
  places: 4,
  placesLeft: 3,
  status: 'open',
  hasEnded: true,
};

function setup(role) {
  const navigate = vi.fn();
  const view = renderHook(() => useAssistant({
    role,
    userId: 'user-1',
    navigate,
    logout: vi.fn(),
    markAllNotificationsRead: vi.fn(),
  }));
  const say = async (text) => {
    let reply;
    await act(async () => { reply = await view.result.current.send(text); });
    return reply;
  };
  return { say, navigate };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('opportunity assistant actions', () => {
  it('only exposes student and management actions to their allowed roles', () => {
    const studentActions = catalogFor(ROLES.NORMAL_STUDENT).actions.map((action) => action.id);
    const advisingActions = catalogFor(ROLES.ADVISING_STUDENT).actions.map((action) => action.id);
    const adminActions = catalogFor(ROLES.ADMINISTRATOR).actions.map((action) => action.id);

    expect(studentActions).toContain('sign_up_for_opportunity');
    expect(advisingActions).toContain('download_opportunity_certificate');
    expect(adminActions).toContain('record_opportunity_completion');
    expect(studentActions).not.toContain('record_opportunity_completion');
    expect(catalogFor(ROLES.ADVISOR).actions.map((action) => action.id)).not.toContain('create_opportunity');
  });

  it('confirms a student sign-up before reserving a place', async () => {
    opportunityApi.open.mockResolvedValue({ items: [opportunity], total: 1 });
    opportunityApi.signUp.mockResolvedValue({});
    const { say, navigate } = setup(ROLES.NORMAL_STUDENT);

    expect(await say('Sign me up for Nursery Tutor opportunity')).toMatch(/reserves one place/i);
    expect(opportunityApi.signUp).not.toHaveBeenCalled();
    expect(await say('yes')).toMatch(/signed up for Nursery Tutor/i);
    expect(opportunityApi.signUp).toHaveBeenCalledWith('op-1');
    expect(navigate).toHaveBeenCalledWith('/opportunities');
  });

  it('passes category filters from a student query to the opportunities API', async () => {
    opportunityApi.open.mockResolvedValue({ items: [], total: 0 });
    const { say } = setup(ROLES.NORMAL_STUDENT);

    expect(await say('Show tutoring opportunities')).toMatch(/no open opportunities/i);
    expect(opportunityApi.open).toHaveBeenCalledWith({ q: undefined, category: 'tutoring', page: 1 });
  });

  it('downloads the selected completed sign-up certificate by sign-up id', async () => {
    opportunityApi.mySignups.mockResolvedValue({
      items: [{ _id: 'signup-1', status: 'completed', opportunity }],
      total: 1,
    });
    opportunityApi.downloadCertificate.mockResolvedValue(undefined);
    const { say } = setup(ROLES.ADVISING_STUDENT);

    expect(await say('Download my certificate for the completed Nursery Tutor opportunity')).toMatch(/certificate.*downloaded/i);
    expect(opportunityApi.downloadCertificate).toHaveBeenCalledWith('signup-1');
  });

  it('confirms an opt-out and releases the selected sign-up by sign-up id', async () => {
    opportunityApi.mySignups.mockResolvedValue({
      items: [{ _id: 'signup-1', status: 'active', opportunity }],
      total: 1,
    });
    opportunityApi.optOut.mockResolvedValue({});
    const { say } = setup(ROLES.NORMAL_STUDENT);

    expect(await say('Opt out of my Nursery Tutor sign-up')).toMatch(/Opt out of Nursery Tutor/i);
    expect(opportunityApi.optOut).not.toHaveBeenCalled();
    expect(await say('yes')).toMatch(/opted out of Nursery Tutor/i);
    expect(opportunityApi.optOut).toHaveBeenCalledWith('signup-1');
  });

  it('confirms an administrator completion decision before recording it', async () => {
    opportunityApi.all.mockResolvedValue({ items: [opportunity], total: 1 });
    opportunityApi.signups.mockResolvedValue({
      items: [{ _id: 'signup-1', status: 'active', student: { fullName: 'Ahmed Hassan' } }],
      total: 1,
    });
    opportunityApi.decideCompletions.mockResolvedValue({});
    const { say } = setup(ROLES.ADMINISTRATOR);

    expect(await say('Mark Ahmed Hassan as completed for the Nursery Tutor opportunity')).toMatch(/issue their certificate/i);
    expect(opportunityApi.decideCompletions).not.toHaveBeenCalled();
    expect(await say('yes')).toMatch(/marked completed/i);
    expect(opportunityApi.decideCompletions).toHaveBeenCalledWith('op-1', ['signup-1'], 'completed');
  });

  it('confirms an administrator edit and preserves the remaining opportunity fields', async () => {
    const editableOpportunity = { ...opportunity, hasEnded: false };
    opportunityApi.all.mockResolvedValue({ items: [editableOpportunity], total: 1 });
    opportunityApi.update.mockResolvedValue({});
    const { say } = setup(ROLES.ADMINISTRATOR);

    expect(await say('Change the pay for the Nursery Tutor opportunity to 3000 EGP'))
      .toMatch(/change the pay of "Nursery Tutor" to 3,000 EGP/i);
    expect(opportunityApi.update).not.toHaveBeenCalled();
    expect(await say('yes')).toMatch(/was updated/i);
    expect(opportunityApi.update).toHaveBeenCalledWith('op-1', expect.objectContaining({
      title: 'Nursery Tutor',
      pay: 3000,
      category: 'tutoring',
      places: 4,
      status: 'open',
    }));
  });

  it('collects and confirms required opportunity fields before creating it', async () => {
    opportunityApi.create.mockResolvedValue({});
    const { say, navigate } = setup(ROLES.ADMINISTRATOR);

    expect(await say('Create a new tutoring opportunity')).toMatch(/opportunity title/i);
    expect(await say('Nursery Tutor')).toMatch(/which department/i);
    expect(await say('Nursery')).toMatch(/describe the opportunity/i);
    expect(await say('Help children practice reading')).toMatch(/start date/i);
    expect(await say('1 September 2027')).toMatch(/end date/i);
    expect(await say('20 December 2027')).toMatch(/pay in EGP/i);
    expect(await say('2500 EGP')).toMatch(/create "Nursery Tutor"/i);
    expect(opportunityApi.create).not.toHaveBeenCalled();

    expect(await say('yes')).toMatch(/was created/i);
    expect(opportunityApi.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Nursery Tutor',
      department: 'Nursery',
      category: 'tutoring',
      description: 'Help children practice reading',
      startDate: '2027-09-01',
      endDate: '2027-12-20',
      pay: 2500,
      places: null,
    }));
    expect(navigate).toHaveBeenCalledWith('/opportunities/manage');
  });
});
