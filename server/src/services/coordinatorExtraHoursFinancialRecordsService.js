import mongoose from 'mongoose';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import { EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';
import { AppError } from '../utils/AppError.js';
import {
  formatDeferredStatus,
  formatPaymentChannel,
  formatPaymentStatus,
} from '../utils/extraHoursFinancialRecordFormatters.js';

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;
const MAX_SEARCH_LENGTH = 120;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readSearch(query) {
  if (query.search === undefined) return '';
  if (typeof query.search !== 'string') throw new AppError('search must be a string.', 400);
  const search = query.search.trim();
  if (search.length > MAX_SEARCH_LENGTH) {
    throw new AppError(`search must be at most ${MAX_SEARCH_LENGTH} characters.`, 400);
  }
  return search;
}

async function buildRecordQueries(search) {
  if (!search) return { paymentQuery: {}, deferredQuery: {} };

  const expression = new RegExp(escapeRegex(search), 'i');
  const paymentAlternatives = [{ transactionReference: expression }];
  const deferredAlternatives = [{ deferredChargeReference: expression }];
  if (OBJECT_ID_PATTERN.test(search)) {
    const requestId = new mongoose.Types.ObjectId(search);
    paymentAlternatives.push({ request: requestId });
    deferredAlternatives.push({ request: requestId });
  }

  const profiles = await StudentProfile.find({ studentId: expression }).select('_id user').lean();
  if (profiles.length > 0) {
    const profileIds = profiles.map(({ _id }) => _id);
    const userIds = profiles.map(({ user }) => user).filter(Boolean);
    paymentAlternatives.push({ studentProfile: { $in: profileIds } }, { student: { $in: userIds } });
    deferredAlternatives.push({ studentProfile: { $in: profileIds } }, { student: { $in: userIds } });
  }

  return {
    paymentQuery: { $or: paymentAlternatives },
    deferredQuery: { $or: deferredAlternatives },
  };
}

function recordDate(value, fallback) {
  return value || fallback || null;
}

function presentPayment(payment, request, profile) {
  return {
    id: String(payment._id),
    recordType: 'payment',
    studentId: profile?.studentId || request?.studentId || '',
    studentName: profile?.user?.fullName || '',
    requestId: String(payment.request),
    amount: payment.amount,
    currency: payment.currency || EXTRA_HOURS_CURRENCY,
    settlementOption: 'Pay Now',
    paymentChannel: formatPaymentChannel(payment.method, payment.cardLast4),
    reference: payment.transactionReference,
    date: recordDate(payment.paidAt, payment.createdAt),
    status: formatPaymentStatus(payment.status),
  };
}

function presentDeferredCharge(charge, request, profile) {
  return {
    id: String(charge._id),
    recordType: 'deferred_charge',
    studentId: profile?.studentId || request?.studentId || '',
    studentName: profile?.user?.fullName || '',
    requestId: String(charge.request),
    amount: charge.amountDue,
    currency: charge.currency || EXTRA_HOURS_CURRENCY,
    settlementOption: 'Add to Next University Installment',
    paymentChannel: charge.installmentLabel || 'Next University Installment',
    reference: charge.deferredChargeReference,
    date: recordDate(charge.confirmedAt, charge.createdAt),
    status: formatDeferredStatus(charge.status),
  };
}

export async function listCoordinatorExtraHoursFinancialRecords(query = {}) {
  const search = readSearch(query);
  const { paymentQuery, deferredQuery } = await buildRecordQueries(search);
  const [payments, deferredCharges] = await Promise.all([
    ExtraHoursPayment.find(paymentQuery).sort({ paidAt: -1, createdAt: -1, _id: -1 }).lean(),
    ExtraHoursDeferredCharge.find(deferredQuery)
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
  ]);
  const requestIds = [...new Set(
    [...payments, ...deferredCharges].map((record) => record.request && String(record.request)).filter(Boolean),
  )];
  if (requestIds.length === 0) return [];

  const requests = await ExtraHoursRequest.find({ _id: { $in: requestIds } })
    .select('studentProfile studentId')
    .lean();
  const requestById = new Map(requests.map((request) => [String(request._id), request]));
  const profileIds = [...new Set([
    ...payments.map((payment) => payment.studentProfile && String(payment.studentProfile)),
    ...deferredCharges.map((charge) => charge.studentProfile && String(charge.studentProfile)),
    ...requests.map((request) => request.studentProfile && String(request.studentProfile)),
  ].filter(Boolean))];
  const profiles = await StudentProfile.find({ _id: { $in: profileIds } })
    .select('studentId user')
    .populate('user', 'fullName')
    .lean();
  const profileById = new Map(profiles.map((profile) => [String(profile._id), profile]));

  const records = [
    ...payments.map((payment) =>
      presentPayment(
        payment,
        requestById.get(String(payment.request)),
        profileById.get(String(payment.studentProfile)),
      ),
    ),
    ...deferredCharges.map((charge) =>
      presentDeferredCharge(
        charge,
        requestById.get(String(charge.request)),
        profileById.get(String(charge.studentProfile)),
      ),
    ),
  ];

  return records.sort((first, second) => {
    const firstTime = first.date ? new Date(first.date).getTime() : 0;
    const secondTime = second.date ? new Date(second.date).getTime() : 0;
    return secondTime - firstTime;
  });
}

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  const spreadsheetSafeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${spreadsheetSafeText.replace(/"/g, '""')}"`;
}

function csvDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export async function exportCoordinatorExtraHoursFinancialRecords(query = {}) {
  const records = await listCoordinatorExtraHoursFinancialRecords(query);
  const rows = [
    [
      'Student ID',
      'Student name',
      'Request ID',
      'Amount',
      'Currency',
      'Settlement option',
      'Payment channel',
      'Transaction / deferred-charge reference',
      'Relevant date (ISO 8601)',
      'Status',
    ],
    ...records.map((record) => [
      record.studentId,
      record.studentName,
      record.requestId,
      record.amount,
      record.currency,
      record.settlementOption,
      record.paymentChannel,
      record.reference,
      csvDateTime(record.date),
      record.status,
    ]),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
  const fileDate = new Date().toISOString().slice(0, 10);
  return {
    csv,
    filename: `extra-hours-financial-records-${fileDate}.csv`,
  };
}
