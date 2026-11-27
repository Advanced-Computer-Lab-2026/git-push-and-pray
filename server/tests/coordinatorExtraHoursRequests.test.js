import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import Notification from '../src/models/Notification.js';
import {
  decideExtraHoursRequest,
  getExtraHoursRequestDetails,
  listCoordinatorExtraHoursRequests,
} from '../src/services/extraHoursRequestService.js';
import {
  listCoordinatorRequests,
  submitDecision,
} from '../src/controllers/extraHoursRequestController.js';

const oid = () => new mongoose.Types.ObjectId();

const coordinatorId = oid();
const advisor1Id = oid();
const advisor2Id = oid();

const student1UserId = oid();
const student1ProfileId = oid();

const student2UserId = oid();
const student2ProfileId = oid();

const probationUserId = oid();
const probationProfileId = oid();

// Mock in-memory records
const users = {
  [String(coordinatorId)]: {
    _id: coordinatorId,
    fullName: 'Dr. Coordinator',
    email: 'coordinator@guc.edu.eg',
    role: 'coordinator',
  },
  [String(advisor1Id)]: {
    _id: advisor1Id,
    fullName: 'Dr. Advisor One',
    email: 'advisor1@guc.edu.eg',
    role: 'advisor',
  },
  [String(advisor2Id)]: {
    _id: advisor2Id,
    fullName: 'Dr. Advisor Two',
    email: 'advisor2@guc.edu.eg',
    role: 'advisor',
  },
  [String(student1UserId)]: {
    _id: student1UserId,
    fullName: 'Kareem Tarek',
    email: 'kareem.tarek@student.guc.edu.eg',
    role: 'advising-student',
  },
  [String(student2UserId)]: {
    _id: student2UserId,
    fullName: 'Nouran Mostafa',
    email: 'nouran.mostafa@student.guc.edu.eg',
    role: 'advising-student',
  },
  [String(probationUserId)]: {
    _id: probationUserId,
    fullName: 'Ahmed Fathi',
    email: 'ahmed.fathi@student.guc.edu.eg',
    role: 'advising-student',
  },
};

const profiles = {
  [String(student1ProfileId)]: {
    _id: student1ProfileId,
    user: student1UserId,
    studentId: '60-10001',
    major: 'CSEN',
    currentSemester: 5,
    gpa: 2.3,
    academicStanding: 'Good Standing',
    maxCreditHours: 30,
    graduatingWithinYear: false,
    pendingRequestTypes: ['Extra Hours'],
  },
  [String(student2ProfileId)]: {
    _id: student2ProfileId,
    user: student2UserId,
    studentId: '60-10002',
    major: 'DMET',
    currentSemester: 8,
    gpa: 2.1,
    academicStanding: 'Good Standing',
    maxCreditHours: 24,
    graduatingWithinYear: true,
    pendingRequestTypes: ['Extra Hours'],
  },
  [String(probationProfileId)]: {
    _id: probationProfileId,
    user: probationUserId,
    studentId: '60-10003',
    major: 'IET',
    currentSemester: 6,
    gpa: 3.8, // GPA >= 3.70 indicates probation on GUC scale
    academicStanding: 'Probation',
    maxCreditHours: 28,
    pendingRequestTypes: ['Extra Hours'],
  },
};

const sampleRequests = [
  {
    _id: oid(),
    student: student1UserId,
    studentProfile: student1ProfileId,
    studentId: '60-10001',
    advisor: advisor1Id,
    requestingAdvisor: advisor1Id,
    courses: [
      {
        code: 'CSEN 401',
        name: 'Computer Programming Lab',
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
      { rule: 'Not on academic probation', passed: true, detail: 'Good Standing' },
      { rule: 'Total hours do not exceed 34', passed: true, detail: '30 + 3 = 33 hrs' },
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
    decidedBy: null,
    decidedAt: null,
    status: 'Pending Approval',
    settlementOption: 'None',
    settlementStatus: 'NotApplicable',
    submissionDate: new Date('2026-10-01T10:00:00Z'),
    createdAt: new Date('2026-10-01T10:00:00Z'),
  },
  {
    _id: oid(),
    student: student2UserId,
    studentProfile: student2ProfileId,
    studentId: '60-10002',
    advisor: advisor2Id,
    requestingAdvisor: advisor2Id,
    courses: [
      {
        code: 'CSEN 501',
        name: 'Advanced Algorithms',
        creditHours: 4,
        isRepeated: false,
        pricePerHour: 800,
        subtotal: 3200,
      },
    ],
    totalHours: 4,
    totalRequestedHours: 4,
    totalCost: 3200,
    currency: 'EGP',
    standardAllowance: 24,
    graduatingWithinYear: true,
    isGraduatingWithinOneYear: true,
    eligibilityChecks: [
      { rule: 'Not on academic probation', passed: true, detail: 'Good Standing' },
      { rule: 'Graduating within one year: up to 34 hrs', passed: true, detail: '24 + 4 = 28 hrs' },
    ],
    eligibilitySnapshot: {
      gpa: 2.1,
      academicStanding: 'Good Standing',
      isProbation: false,
      currentSemester: 8,
      standardAllowance: 24,
      isGraduatingWithinOneYear: true,
      maxAllowedExtraHours: 10,
      resultingTotalHours: 28,
    },
    coordinatorDecision: 'Approved',
    responseNote: 'Approved for graduating semester.',
    coordinatorNote: 'Approved for graduating semester.',
    decidedBy: coordinatorId,
    decidedAt: new Date('2026-10-02T12:00:00Z'),
    status: 'Awaiting Payment Choice',
    settlementOption: 'PayNow',
    settlementStatus: 'AwaitingPaymentChoice',
    submissionDate: new Date('2026-10-02T09:00:00Z'),
    createdAt: new Date('2026-10-02T09:00:00Z'),
  },
];

function setupMocks() {
  const store = sampleRequests.map((r) => ({ ...r, courses: [...r.courses] }));
  const notificationsCreated = [];

  Notification.create = async (doc) => {
    notificationsCreated.push(doc);
    return doc;
  };

  User.find = (filter) => ({
    select: () => ({
      lean: async () => {
        return Object.values(users).filter((u) => {
          if (filter?.$or) {
            return filter.$or.some((clause) => {
              if (clause.fullName instanceof RegExp) return clause.fullName.test(u.fullName);
              if (clause.email instanceof RegExp) return clause.email.test(u.email);
              return false;
            });
          }
          if (filter?.fullName instanceof RegExp) {
            return filter.fullName.test(u.fullName);
          }
          return true;
        });
      },
    }),
  });

  StudentProfile.find = (filter) => ({
    select: () => ({
      lean: async () => {
        return Object.values(profiles).filter((p) => {
          if (filter?.studentId instanceof RegExp) {
            return filter.studentId.test(p.studentId);
          }
          return true;
        });
      },
    }),
  });

  StudentProfile.findById = (id) => ({
    populate: () => ({
      lean: async () => {
        const found = profiles[String(id)];
        if (!found) return null;
        return { ...found, user: users[String(found.user)] };
      },
    }),
  });

  StudentProfile.findOne = (filter) => ({
    populate: () => ({
      lean: async () => {
        const found = Object.values(profiles).find((p) => String(p.user) === String(filter?.user));
        if (!found) return null;
        return { ...found, user: users[String(found.user)] };
      },
    }),
  });

  StudentProfile.updateOne = async () => ({ acknowledged: true });

  // Typed student notifications (Req 117) check the recipient's role and that the request is theirs.
  User.findById = (id) => ({
    select: () => ({ lean: async () => users[String(id)] || null }),
  });

  ExtraHoursRequest.exists = async (filter = {}) => {
    const match = store.some((item) => {
      if (filter._id?.$ne !== undefined) {
        if (String(item._id) === String(filter._id.$ne)) return false;
      } else if (filter._id && String(item._id) !== String(filter._id)) {
        return false;
      }
      if (filter.student && String(item.student) !== String(filter.student)) return false;
      if (filter.studentProfile && String(item.studentProfile) !== String(filter.studentProfile)) return false;
      if (filter.status?.$in && !filter.status.$in.includes(item.status)) return false;
      return true;
    });
    return match ? { _id: filter._id } : null;
  };

  ExtraHoursRequest.find = (filter = {}) => ({
    populate: function () {
      return this;
    },
    sort: function () {
      return this;
    },
    lean: async function () {
      return store
        .filter((item) => {
          if (filter.$or) {
            const matches = filter.$or.some((clause) => {
              if (clause.studentId instanceof RegExp) return clause.studentId.test(item.studentId);
              if (clause.studentProfile?.$in) {
                return clause.studentProfile.$in.map(String).includes(String(item.studentProfile));
              }
              if (clause.student?.$in) {
                return clause.student.$in.map(String).includes(String(item.student));
              }
              return false;
            });
            if (!matches) return false;
          }
          if (filter.$and) {
            for (const clause of filter.$and) {
              if (clause.$or) {
                const subMatches = clause.$or.some((sub) => {
                  if (sub.advisor) {
                    if (sub.advisor.$in) return sub.advisor.$in.map(String).includes(String(item.advisor));
                    return String(item.advisor) === String(sub.advisor);
                  }
                  if (sub.requestingAdvisor) {
                    if (sub.requestingAdvisor.$in) return sub.requestingAdvisor.$in.map(String).includes(String(item.requestingAdvisor));
                    return String(item.requestingAdvisor) === String(sub.requestingAdvisor);
                  }
                  return false;
                });
                if (!subMatches) return false;
              }
            }
          }
          if (filter.coordinatorDecision) {
            if (filter.coordinatorDecision.$in) {
              if (!filter.coordinatorDecision.$in.includes(item.coordinatorDecision)) return false;
            } else if (item.coordinatorDecision !== filter.coordinatorDecision) {
              return false;
            }
          }
          if (filter.settlementOption) {
            if (filter.settlementOption.$in) {
              if (!filter.settlementOption.$in.includes(item.settlementOption)) return false;
            } else if (item.settlementOption !== filter.settlementOption) {
              return false;
            }
          }
          if (filter.settlementStatus) {
            if (filter.settlementStatus.$in) {
              if (!filter.settlementStatus.$in.includes(item.settlementStatus)) return false;
            } else if (item.settlementStatus !== filter.settlementStatus) {
              return false;
            }
          }
          return true;
        })
        .map((r) => ({
          ...r,
          student: users[String(r.student)],
          studentProfile: profiles[String(r.studentProfile)],
          advisor: users[String(r.advisor)],
          requestingAdvisor: users[String(r.requestingAdvisor)],
          decidedBy: r.decidedBy ? users[String(r.decidedBy)] : null,
        }));
    },
  });

  ExtraHoursRequest.findById = (id) => {
    const item = store.find((r) => String(r._id) === String(id));
    if (!item) {
      return {
        populate: function () {
          return this;
        },
        lean: async () => null,
      };
    }

    const doc = {
      ...item,
      save: async function () {
        Object.assign(item, this);
        return this;
      },
      populate: function () {
        return this;
      },
      lean: async function () {
        return {
          ...item,
          student: users[String(item.student)],
          studentProfile: profiles[String(item.studentProfile)],
          advisor: users[String(item.advisor)],
          requestingAdvisor: users[String(item.requestingAdvisor)],
          decidedBy: item.decidedBy ? users[String(item.decidedBy)] : null,
        };
      },
    };
    return doc;
  };


  return { store, notificationsCreated };
}

describe('Coordinator Extra-Hours Requests Service & Controller (Reqs 84-87)', () => {
  test('Req 84: Coordinator views all extra-hours requests with complete details', async () => {
    setupMocks();

    const results = await listCoordinatorExtraHoursRequests({});
    assert.strictEqual(results.length, 2);

    const first = results[0];
    // 1. Student details
    assert.strictEqual(first.student.fullName, 'Kareem Tarek');
    assert.strictEqual(first.student.studentId, '60-10001');
    assert.strictEqual(first.student.email, 'kareem.tarek@student.guc.edu.eg');
    assert.strictEqual(first.student.semester, 5);
    assert.strictEqual(first.student.gpa, 2.3);
    assert.strictEqual(first.student.academicStanding, 'Good Standing');

    // 2. Requesting Advisor details
    assert.strictEqual(first.advisor.fullName, 'Dr. Advisor One');
    assert.strictEqual(first.advisor.email, 'advisor1@guc.edu.eg');

    // 3. Requested courses and credit hours
    assert.strictEqual(first.courses.length, 2);
    assert.strictEqual(first.totalHours, 3);

    // 4. Eligibility checks
    assert.ok(first.eligibilityChecks.length >= 2);
    assert.strictEqual(first.standardAllowance, 30);
    assert.strictEqual(first.graduatingWithinYear, false);

    // 5. Itemized cost
    assert.strictEqual(first.courses[0].pricePerHour, 1000); // repeated rate
    assert.strictEqual(first.courses[1].pricePerHour, 800);  // new rate
    assert.strictEqual(first.totalCost, 2800);
    assert.strictEqual(first.currency, 'EGP');

    // 6. Coordinator decision and note
    assert.strictEqual(first.coordinatorDecision, 'Pending');

    // 7. Settlement details
    assert.strictEqual(first.settlementOption, 'None');
    assert.strictEqual(first.settlementStatus, 'NotApplicable');

    // 8. Submission date
    assert.ok(first.submissionDate);

    // Verify single request detail lookup
    const details = await getExtraHoursRequestDetails(first._id);
    assert.strictEqual(details.studentId, '60-10001');
    assert.strictEqual(details.totalHours, 3);
  });

  test('Req 85: Coordinator searches requests using a student ID', async () => {
    setupMocks();

    const searchHits = await listCoordinatorExtraHoursRequests({ studentId: '60-10001' });
    assert.strictEqual(searchHits.length, 1);
    assert.strictEqual(searchHits[0].studentId, '60-10001');

    const searchNone = await listCoordinatorExtraHoursRequests({ studentId: '99-99999' });
    assert.strictEqual(searchNone.length, 0);
  });

  test('Req 86: Coordinator filters extra-hours requests by decision, advisor, option, and status', async () => {
    setupMocks();

    // Filter by Coordinator decision
    const pendingRequests = await listCoordinatorExtraHoursRequests({ coordinatorDecision: 'Pending' });
    assert.strictEqual(pendingRequests.length, 1);
    assert.strictEqual(pendingRequests[0].coordinatorDecision, 'Pending');

    const approvedRequests = await listCoordinatorExtraHoursRequests({ coordinatorDecision: 'Approved' });
    assert.strictEqual(approvedRequests.length, 1);
    assert.strictEqual(approvedRequests[0].coordinatorDecision, 'Approved');

    // Filter by Requesting Advisor
    const adv1Requests = await listCoordinatorExtraHoursRequests({ advisor: 'Dr. Advisor One' });
    assert.strictEqual(adv1Requests.length, 1);
    assert.strictEqual(adv1Requests[0].advisor.fullName, 'Dr. Advisor One');

    // Filter by Settlement Option
    const payNowRequests = await listCoordinatorExtraHoursRequests({ settlementOption: 'PayNow' });
    assert.strictEqual(payNowRequests.length, 1);
    assert.strictEqual(payNowRequests[0].settlementOption, 'PayNow');

    // Filter by Settlement Status
    const awaitingRequests = await listCoordinatorExtraHoursRequests({
      settlementStatus: 'AwaitingPaymentChoice',
    });
    assert.strictEqual(awaitingRequests.length, 1);
    assert.strictEqual(awaitingRequests[0].settlementStatus, 'AwaitingPaymentChoice');

    // Combining search and filters
    const combined = await listCoordinatorExtraHoursRequests({
      studentId: '60-10002',
      coordinatorDecision: 'Approved',
      settlementStatus: 'AwaitingPaymentChoice',
    });
    assert.strictEqual(combined.length, 1);
    assert.strictEqual(combined[0].studentId, '60-10002');
  });

  test('Req 87: Coordinator approves request and provides response note without prematurely activating hours', async () => {
    const { store, notificationsCreated } = setupMocks();
    const pendingReq = store[0];

    const decided = await decideExtraHoursRequest(coordinatorId, pendingReq._id, {
      decision: 'Approved',
      responseNote: 'Eligibility verified, approved for semester 5.',
    });

    assert.strictEqual(decided.coordinatorDecision, 'Approved');
    assert.strictEqual(decided.status, 'Awaiting Payment Choice');
    assert.strictEqual(decided.settlementStatus, 'AwaitingPaymentChoice');
    assert.strictEqual(decided.responseNote, 'Eligibility verified, approved for semester 5.');
    assert.ok(decided.decidedAt);
    assert.strictEqual(String(decided.decidedBy.id), String(coordinatorId));

    // CRITICAL RULE CHECK: Student's maxCreditHours in profile MUST NOT have changed
    const studentProfile = profiles[String(student1ProfileId)];
    assert.strictEqual(
      studentProfile.maxCreditHours,
      30,
      'Approval alone must NOT prematurely activate extra hours on student allowance',
    );

    // Notifications sent to student & requesting advisor
    assert.ok(notificationsCreated.length >= 2);
    assert.ok(notificationsCreated.some((n) => String(n.recipient) === String(student1UserId)));
    assert.ok(notificationsCreated.some((n) => String(n.recipient) === String(advisor1Id)));
  });

  test('Req 87: Coordinator rejection sets status to Rejected and settlementStatus to NotApplicable', async () => {
    const { store, notificationsCreated } = setupMocks();
    const pendingReq = store[0];

    const decided = await decideExtraHoursRequest(coordinatorId, pendingReq._id, {
      decision: 'Rejected',
      responseNote: 'Prerequisites missing for course.',
    });

    assert.strictEqual(decided.coordinatorDecision, 'Rejected');
    assert.strictEqual(decided.status, 'Rejected');
    assert.strictEqual(decided.settlementStatus, 'NotApplicable');
    assert.strictEqual(decided.responseNote, 'Prerequisites missing for course.');
    assert.ok(decided.decidedAt);

    // Notifications sent
    assert.ok(notificationsCreated.some((n) => String(n.recipient) === String(student1UserId)));
  });

  test('Req 87: Re-verification fails upon approval if student is on academic probation', async () => {
    const { store } = setupMocks();
    // Point pending request to probation student
    const probationReqId = oid();
    store.push({
      _id: probationReqId,
      student: probationUserId,
      studentProfile: probationProfileId,
      studentId: '60-10003',
      advisor: advisor1Id,
      requestingAdvisor: advisor1Id,
      courses: [{ code: 'CSEN 401', creditHours: 3, isRepeated: true, pricePerHour: 1000, subtotal: 3000 }],
      totalHours: 3,
      totalCost: 3000,
      standardAllowance: 28,
      graduatingWithinYear: false,
      coordinatorDecision: 'Pending',
      status: 'Pending Approval',
      settlementStatus: 'NotApplicable',
    });

    await assert.rejects(
      async () => {
        await decideExtraHoursRequest(coordinatorId, probationReqId, {
          decision: 'Approved',
          responseNote: 'Attempt approval on probation student',
        });
      },
      (err) => {
        assert.strictEqual(err.statusCode, 422);
        assert.match(err.message, /probation/i);
        return true;
      },
    );
  });

  test('Controller integration: listCoordinatorRequests and submitDecision return proper API responses', async () => {
    setupMocks();

    let capturedStatus = 200;
    let capturedBody = null;
    const res = {
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(body) {
        capturedBody = body;
        return this;
      },
    };

    // Test list controller
    const listReq = { query: { coordinatorDecision: 'Pending' } };
    await listCoordinatorRequests(listReq, res, (err) => assert.fail(err));
    assert.strictEqual(capturedStatus, 200);
    assert.strictEqual(capturedBody.success, true);
    assert.strictEqual(capturedBody.data.requests.length, 1);

    // Test decision controller
    const decisionReq = {
      user: { _id: coordinatorId, role: 'coordinator' },
      params: { id: sampleRequests[0]._id },
      body: { decision: 'Approved', responseNote: 'Controller approval test' },
    };
    await submitDecision(decisionReq, res, (err) => assert.fail(err));
    assert.strictEqual(capturedStatus, 200);
    assert.strictEqual(capturedBody.success, true);
    assert.strictEqual(capturedBody.data.request.coordinatorDecision, 'Approved');
    assert.strictEqual(capturedBody.data.request.status, 'Awaiting Payment Choice');
  });
});
