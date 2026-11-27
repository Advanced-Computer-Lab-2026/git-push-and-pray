import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import CoordinatorExtraHoursRequests from './CoordinatorExtraHoursRequests';
import {
  decideExtraHoursRequest,
  getCoordinatorExtraHoursRequests,
  getExtraHoursRequestDetails,
} from '../services/extraHoursRequestService';

vi.mock('../services/extraHoursRequestService', () => ({
  getCoordinatorExtraHoursRequests: vi.fn(),
  getExtraHoursRequestDetails: vi.fn(),
  decideExtraHoursRequest: vi.fn(),
  approveExtraHoursRequest: vi.fn(),
  rejectExtraHoursRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mockRequest = (id = 'req-1', overrides = {}) => ({
  id,
  _id: id,
  studentId: '60-10001',
  student: {
    id: 'user-s1',
    fullName: 'Kareem Tarek',
    email: 'kareem.tarek@student.guc.edu.eg',
    studentId: '60-10001',
    semester: 5,
    currentSemester: 5,
    gpa: 2.3,
    academicStanding: 'Good Standing',
    major: 'Computer Science',
  },
  advisor: {
    id: 'adv-1',
    fullName: 'Dr. Mona Sherif',
    email: 'mona.sherif@guc.edu.eg',
  },
  requestingAdvisor: {
    id: 'adv-1',
    fullName: 'Dr. Mona Sherif',
    email: 'mona.sherif@guc.edu.eg',
  },
  courses: [
    {
      code: 'CSEN 401',
      name: 'Software Engineering',
      creditHours: 2,
      isRepeated: true,
      pricePerHour: 1000,
      subtotal: 2000,
    },
    {
      code: 'DE 404',
      name: 'German IV',
      creditHours: 1,
      isRepeated: false,
      pricePerHour: 800,
      subtotal: 800,
    },
  ],
  totalHours: 3,
  totalRequestedHours: 3,
  totalCost: 2800,
  currency: 'EGP',
  standardAllowance: 30,
  graduatingWithinYear: false,
  isGraduatingWithinOneYear: false,
  eligibilityChecks: [
    { rule: 'Not on academic probation', passed: true, detail: 'Standing: Good Standing' },
    { rule: 'Total hours do not exceed 34', passed: true, detail: '30 + 3 = 33 hrs' },
    { rule: 'Not graduating within one year: at most 3 hours above allowance', passed: true, detail: 'Limit 3 extra hours' },
  ],
  eligibilitySnapshot: {
    gpa: 2.3,
    academicStanding: 'Good Standing',
    isProbation: false,
    currentSemester: 5,
    standardAllowance: 30,
    isGraduatingWithinOneYear: false,
    maxAllowedExtraHours: 3,
    resultingTotalHours: 33,
  },
  coordinatorDecision: 'Pending',
  responseNote: '',
  coordinatorNote: '',
  settlementOption: 'None',
  settlementStatus: 'NotApplicable',
  submissionDate: '2026-10-15T10:30:00.000Z',
  ...overrides,
});

describe('CoordinatorExtraHoursRequests (Reqs 84, 85, 86, 87)', () => {
  it('Req 84: renders summary list of extra-hours requests with all essential fields', async () => {
    getCoordinatorExtraHoursRequests.mockResolvedValue([mockRequest('req-1')]);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('coordinator-requests-table')).toBeInTheDocument();
    expect(screen.getByTestId('row-student-id')).toHaveTextContent('60-10001');
    expect(screen.getByText('Kareem Tarek')).toBeInTheDocument();
    expect(screen.getByTestId('row-advisor-name')).toHaveTextContent('Dr. Mona Sherif');
    expect(screen.getByText('mona.sherif@guc.edu.eg')).toBeInTheDocument();
    expect(screen.getByText('CSEN 401')).toBeInTheDocument();
    expect(screen.getByText('DE 404')).toBeInTheDocument();
    expect(screen.getByText('3 hrs')).toBeInTheDocument();
    expect(screen.getByText(/2,800/)).toBeInTheDocument();
    expect(screen.getByTestId('decision-badge')).toHaveTextContent('Pending');
  });

  it('Req 84: opens inspection modal and shows all 8 required detail sections', async () => {
    const r1 = mockRequest('req-1');
    getCoordinatorExtraHoursRequests.mockResolvedValue([r1]);
    getExtraHoursRequestDetails.mockResolvedValue(r1);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    const inspectBtn = await screen.findByTestId('inspect-btn-req-1');
    fireEvent.click(inspectBtn);

    expect(await screen.findByTestId('request-inspection-modal')).toBeInTheDocument();

    // 1. Student details
    expect(screen.getByTestId('detail-student-name')).toHaveTextContent('Kareem Tarek');
    expect(screen.getByTestId('detail-student-id')).toHaveTextContent('60-10001');
    expect(screen.getByTestId('detail-student-email')).toHaveTextContent('kareem.tarek@student.guc.edu.eg');
    expect(screen.getByTestId('detail-student-semester')).toHaveTextContent('5');
    expect(screen.getByTestId('detail-student-gpa')).toHaveTextContent('2.3 · Good Standing');

    // 2. Requesting Advisor details
    expect(screen.getByTestId('detail-advisor-name')).toHaveTextContent('Dr. Mona Sherif');
    expect(screen.getByTestId('detail-advisor-email')).toHaveTextContent('mona.sherif@guc.edu.eg');

    // 3 & 5. Requested courses & Itemized cost
    expect(screen.getByTestId('detail-courses-table')).toBeInTheDocument();
    expect(screen.getByText('Repeated (EGP 1,000/hr)')).toBeInTheDocument();
    expect(screen.getByText('New (EGP 800/hr)')).toBeInTheDocument();
    expect(screen.getByTestId('detail-total-cost')).toHaveTextContent('2,800');

    // 4. Eligibility checks
    expect(screen.getByTestId('detail-eligibility-checks')).toBeInTheDocument();
    expect(screen.getByText('Not on academic probation')).toBeInTheDocument();
    expect(screen.getByText('Total hours do not exceed 34')).toBeInTheDocument();

    // 6, 7 & 8. Decision, Settlement & Submission Date
    expect(screen.getByTestId('detail-submission-date')).not.toBeEmptyDOMElement();
    expect(screen.getByTestId('detail-settlement-option')).toHaveTextContent('None');
    expect(screen.getByTestId('detail-settlement-status')).toHaveTextContent('NotApplicable');

    // Reversible navigation back
    fireEvent.click(screen.getByTestId('back-to-requests-btn'));
    expect(screen.queryByTestId('request-inspection-modal')).not.toBeInTheDocument();
  });

  it('Req 85: searches extra-hours requests by student ID', async () => {
    getCoordinatorExtraHoursRequests.mockResolvedValue([mockRequest('req-1')]);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    const searchInput = await screen.findByLabelText('Search by student ID');
    fireEvent.change(searchInput, { target: { value: '60-10001' } });
    fireEvent.click(screen.getByTestId('search-submit-btn'));

    expect(getCoordinatorExtraHoursRequests).toHaveBeenCalledWith(
      expect.objectContaining({ studentId: '60-10001' }),
    );
  });

  it('Req 86: filters extra-hours requests by decision, advisor, settlement option, and settlement status', async () => {
    getCoordinatorExtraHoursRequests.mockResolvedValue([mockRequest('req-1')]);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    await screen.findByTestId('coordinator-requests-table');

    // Change Decision filter
    fireEvent.change(screen.getByTestId('filter-decision-select'), { target: { value: 'Approved' } });
    expect(getCoordinatorExtraHoursRequests).toHaveBeenCalledWith(
      expect.objectContaining({ coordinatorDecision: 'Approved' }),
    );

    // Change Settlement Option filter
    fireEvent.change(screen.getByTestId('filter-settlement-option-select'), { target: { value: 'PayNow' } });
    expect(getCoordinatorExtraHoursRequests).toHaveBeenCalledWith(
      expect.objectContaining({ settlementOption: 'PayNow' }),
    );

    // Change Settlement Status filter
    fireEvent.change(screen.getByTestId('filter-settlement-status-select'), {
      target: { value: 'AwaitingPaymentChoice' },
    });
    expect(getCoordinatorExtraHoursRequests).toHaveBeenCalledWith(
      expect.objectContaining({ settlementStatus: 'AwaitingPaymentChoice' }),
    );

    // Reset filters
    fireEvent.click(screen.getByTestId('reset-filters-btn'));
    expect(screen.getByTestId('filter-decision-select')).toHaveValue('All');
    expect(screen.getByTestId('filter-settlement-option-select')).toHaveValue('All');
    expect(screen.getByTestId('filter-settlement-status-select')).toHaveValue('All');
  });

  it('Req 87: approves request, provides response note, and verifies status transitions without activating hours prematurely', async () => {
    const r1 = mockRequest('req-1', { coordinatorDecision: 'Pending', settlementStatus: 'NotApplicable' });
    const approvedR1 = mockRequest('req-1', {
      coordinatorDecision: 'Approved',
      status: 'Awaiting Payment Choice',
      settlementStatus: 'AwaitingPaymentChoice',
      responseNote: 'Approved: courses verified.',
    });

    getCoordinatorExtraHoursRequests.mockResolvedValue([r1]);
    getExtraHoursRequestDetails.mockResolvedValue(r1);
    decideExtraHoursRequest.mockResolvedValue(approvedR1);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('inspect-btn-req-1'));
    expect(await screen.findByTestId('request-inspection-modal')).toBeInTheDocument();

    // Fill response note
    const noteInput = screen.getByTestId('response-note-input');
    fireEvent.change(noteInput, { target: { value: 'Approved: courses verified.' } });

    // Click Approve
    fireEvent.click(screen.getByTestId('approve-request-btn'));

    // Confirm dialog appears with critical rule reminder
    expect(screen.getByTestId('decision-confirm-dialog')).toBeInTheDocument();
    expect(screen.getByText(/Approval alone/i)).toBeInTheDocument();
    expect(screen.getByText(/DOES NOT/i)).toBeInTheDocument();
    expect(screen.getByTestId('decision-confirm-dialog')).toHaveTextContent(/activate the extra hours/i);

    // Confirm execute
    fireEvent.click(screen.getByTestId('confirm-execute-decision-btn'));

    await waitFor(() => {
      expect(decideExtraHoursRequest).toHaveBeenCalledWith('req-1', {
        decision: 'Approved',
        responseNote: 'Approved: courses verified.',
      });
    });

    // Verification of state update
    expect(await screen.findByText(/has been approved successfully/i)).toBeInTheDocument();
  });

  it('Req 87: rejects request with a response note', async () => {
    const r1 = mockRequest('req-1', { coordinatorDecision: 'Pending' });
    const rejectedR1 = mockRequest('req-1', {
      coordinatorDecision: 'Rejected',
      status: 'Rejected',
      settlementStatus: 'NotApplicable',
      responseNote: 'Student has not satisfied prerequisites.',
    });

    getCoordinatorExtraHoursRequests.mockResolvedValue([r1]);
    getExtraHoursRequestDetails.mockResolvedValue(r1);
    decideExtraHoursRequest.mockResolvedValue(rejectedR1);

    render(
      <MemoryRouter>
        <CoordinatorExtraHoursRequests />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('inspect-btn-req-1'));
    expect(await screen.findByTestId('request-inspection-modal')).toBeInTheDocument();

    // Fill response note
    const noteInput = screen.getByTestId('response-note-input');
    fireEvent.change(noteInput, { target: { value: 'Student has not satisfied prerequisites.' } });

    // Click Reject
    fireEvent.click(screen.getByTestId('reject-request-btn'));
    expect(screen.getByTestId('decision-confirm-dialog')).toBeInTheDocument();

    // Confirm execute
    fireEvent.click(screen.getByTestId('confirm-execute-decision-btn'));

    await waitFor(() => {
      expect(decideExtraHoursRequest).toHaveBeenCalledWith('req-1', {
        decision: 'Rejected',
        responseNote: 'Student has not satisfied prerequisites.',
      });
    });

    expect(await screen.findByText(/has been rejected successfully/i)).toBeInTheDocument();
  });
});
