import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';

export async function buildRecords(q = '') {
  const query = typeof q === 'string' ? q.trim() : '';
  const queryLower = query.toLowerCase();
  const requestIdQuery = /^[a-f\d]{24}$/i.test(query) ? queryLower : null;
  const requests = await ExtraHoursRequest.find({}).lean();
  if (requests.length === 0) return [];

  const requestIds = requests.map((request) => request._id);
  const studentIds = [...new Set(requests.map((request) => String(request.student)))];
  const studentProfileIds = [
    ...new Set(requests.map((request) => String(request.studentProfile))),
  ];

  const [payments, deferredCharges, users, studentProfiles] = await Promise.all([
    ExtraHoursPayment.find({
      request: { $in: requestIds },
      status: { $ne: 'cancelled' },
    })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursDeferredCharge.find({
      request: { $in: requestIds },
      status: { $ne: 'cancelled' },
    })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    User.find({ _id: { $in: studentIds } })
      .select('fullName')
      .lean(),
    StudentProfile.find({ _id: { $in: studentProfileIds } })
      .select('studentId')
      .lean(),
  ]);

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
      };
    })
    .filter((record) => {
      if (!query) return true;

      if (
        record.student.studentId &&
        String(record.student.studentId).toLowerCase() === queryLower
      ) {
        return true;
      }

      if (requestIdQuery && record.request.toLowerCase() === requestIdQuery) {
        return true;
      }

      const payment = paymentByRequest.get(record.request);
      const deferredCharge = deferredChargeByRequest.get(record.request);
      return (
        String(payment?.transactionReference ?? '').toLowerCase().includes(queryLower) ||
        String(deferredCharge?.deferredChargeReference ?? '')
          .toLowerCase()
          .includes(queryLower)
      );
    })
    .sort((a, b) => {
      const timeA = a.date ? new Date(a.date).getTime() : 0;
      const timeB = b.date ? new Date(b.date).getTime() : 0;
      return timeB - timeA;
    });
}
