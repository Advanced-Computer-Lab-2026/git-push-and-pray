import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { formatPaymentChannel } from '../utils/extraHoursFinancialRecordFormatters.js';

const parseDateFilter = (value) => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError('Date must be in YYYY-MM-DD format.', 400);
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError('Date must be in YYYY-MM-DD format.', 400);
  }
  return value;
};

const normalizeSelectFilter = (value) => {
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  return normalized.toLowerCase() === 'all' ? '' : normalized;
};

const loadRequests = (filter = {}) => ExtraHoursRequest.find(filter).lean();

async function loadFinancialRecords(requestIds, { includeCancelled = false } = {}) {
  const paymentFilter = { request: { $in: requestIds } };
  const deferredChargeFilter = { request: { $in: requestIds } };

  if (!includeCancelled) {
    paymentFilter.status = { $ne: 'cancelled' };
    deferredChargeFilter.status = { $ne: 'cancelled' };
  }

  const [payments, deferredCharges] = await Promise.all([
    ExtraHoursPayment.find(paymentFilter)
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursDeferredCharge.find(deferredChargeFilter)
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
  ]);
  return { payments, deferredCharges };
}

async function loadStudentDetails(studentIds, studentProfileIds, includeEmail = false) {
  const [users, studentProfiles] = await Promise.all([
    User.find({ _id: { $in: studentIds } })
      .select(includeEmail ? 'fullName email' : 'fullName')
      .lean(),
    StudentProfile.find({ _id: { $in: studentProfileIds } })
      .select('studentId')
      .lean(),
  ]);
  return { users, studentProfiles };
}

export async function buildRecords(q = '', filters = {}) {
  const query = typeof q === 'string' ? q.trim() : '';
  const queryLower = query.toLowerCase();
  const requestIdQuery = /^[a-f\d]{24}$/i.test(query) ? queryLower : null;
  const from = parseDateFilter(filters.from);
  const to = parseDateFilter(filters.to);
  const settlementOption = normalizeSelectFilter(filters.settlementOption);
  const status = normalizeSelectFilter(filters.status);
  const requests = await loadRequests();
  if (requests.length === 0) return [];

  const requestIds = requests.map((request) => request._id);
  const studentIds = [...new Set(requests.map((request) => String(request.student)))];
  const studentProfileIds = [
    ...new Set(requests.map((request) => String(request.studentProfile))),
  ];

  const [financialRecords, studentDetails] = await Promise.all([
    loadFinancialRecords(requestIds),
    loadStudentDetails(studentIds, studentProfileIds),
  ]);
  const { payments, deferredCharges } = financialRecords;
  const { users, studentProfiles } = studentDetails;

  const latestByRequest = (records) => {
    const latest = new Map();
    for (const record of records) {
      const requestId = String(record.request);
      if (!latest.has(requestId)) latest.set(requestId, record);
    }
    return latest;
  };

  const paymentByRequest = latestByRequest(payments);
  const deferredChargeByRequest = latestByRequest(deferredCharges);
  const referencesByRequest = new Map();
  for (const payment of payments) {
    const requestId = String(payment.request);
    const references = referencesByRequest.get(requestId) || [];
    references.push(payment.transactionReference);
    referencesByRequest.set(requestId, references);
  }
  for (const charge of deferredCharges) {
    const requestId = String(charge.request);
    const references = referencesByRequest.get(requestId) || [];
    references.push(charge.deferredChargeReference);
    referencesByRequest.set(requestId, references);
  }
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const studentProfileById = new Map(
    studentProfiles.map((profile) => [String(profile._id), profile]),
  );

  return requests
    .map((request) => {
      const requestId = String(request._id);
      const payment = paymentByRequest.get(requestId);
      const deferredCharge = deferredChargeByRequest.get(requestId);
      const user = userById.get(String(request.student));
      const studentProfile = studentProfileById.get(String(request.studentProfile));

      const amount =
        payment?.amount ?? deferredCharge?.amountDue ?? request.totalCost;
      const reference =
        payment?.transactionReference ??
        deferredCharge?.deferredChargeReference ??
        null;
      const date =
        request.settlementOption === 'pay_now'
          ? payment?.paidAt ?? null
          : request.settlementOption === 'next_installment'
            ? deferredCharge?.confirmedAt ?? null
            : request.decidedAt;

      return {
        student: {
          fullName: user?.fullName ?? null,
          studentId: studentProfile?.studentId ?? null,
        },
        request: requestId,
        amount,
        currency: payment?.currency ?? deferredCharge?.currency ?? request.currency,
        settlementOption: request.settlementOption,
        reference,
        date,
        status: request.status,
        paymentChannel: payment
          ? formatPaymentChannel(payment.method, payment.cardLast4)
          : deferredCharge?.installmentLabel ?? '',
      };
    })
    .filter((record) => {
      if (query) {
        const matchesStudentId =
          record.student.studentId &&
          String(record.student.studentId).toLowerCase() === queryLower;
        const matchesRequestId =
          requestIdQuery && record.request.toLowerCase() === requestIdQuery;
        const matchesReference = (referencesByRequest.get(record.request) || []).some(
          (reference) => String(reference ?? '').toLowerCase().includes(queryLower),
        );

        if (!matchesStudentId && !matchesRequestId && !matchesReference) return false;
      }

      if (settlementOption && record.settlementOption !== settlementOption) return false;
      if (status && record.status !== status) return false;

      if (from || to) {
        if (!record.date) return false;
        const recordDate = new Date(record.date);
        if (Number.isNaN(recordDate.getTime())) return false;
        const dateOnly = recordDate.toISOString().slice(0, 10);
        if (from && dateOnly < from) return false;
        if (to && dateOnly > to) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const timeA = a.date ? new Date(a.date).getTime() : 0;
      const timeB = b.date ? new Date(b.date).getTime() : 0;
      return timeB - timeA;
    });
}

export async function getRecordDetails(requestId) {
  if (typeof requestId !== 'string' || !/^[a-f\d]{24}$/i.test(requestId)) {
    throw new AppError('Request ID must be a valid ObjectId.', 400);
  }

  const [request] = await loadRequests({ _id: requestId });
  if (!request) throw new AppError('Extra-hours request not found.', 404);

  const [financialRecords, studentDetails] = await Promise.all([
    loadFinancialRecords([request._id], { includeCancelled: true }),
    loadStudentDetails([request.student], [request.studentProfile], true),
  ]);
  const user = studentDetails.users[0];
  const studentProfile = studentDetails.studentProfiles[0];

  return {
    request,
    student: {
      fullName: user?.fullName ?? null,
      email: user?.email ?? null,
      studentId: studentProfile?.studentId ?? null,
    },
    payments: financialRecords.payments,
    deferredCharges: financialRecords.deferredCharges,
  };
}
