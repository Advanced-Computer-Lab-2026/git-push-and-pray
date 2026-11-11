import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';
import { AppError } from '../utils/AppError.js';

/**
 * Req 97: An Advising Student views their extra-hours payment and deferred-charge history
 * including each record's settlement option and status.
 */

const formatPaymentStatus = (status) => {
  switch (String(status || '').toLowerCase()) {
    case 'paid':
      return 'Paid';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'refunded':
      return 'Refunded';
    default:
      return status || 'Paid';
  }
};

const formatDeferredStatus = (status) => {
  switch (String(status || '').toLowerCase()) {
    case 'outstanding':
      return 'Deferred to Next Installment';
    case 'settled':
      return 'Paid';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status || 'Deferred to Next Installment';
  }
};

const formatPaymentChannel = (method, cardLast4) => {
  if (method === 'wallet') return 'Student Wallet';
  if (method === 'gateway') {
    return cardLast4 ? `Payment Gateway (•••• ${cardLast4})` : 'Payment Gateway';
  }
  return 'Immediate Payment';
};

export async function listExtraHoursFinancialHistoryForStudent(userId) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const [payments, deferredCharges, requests] = await Promise.all([
    ExtraHoursPayment.find({ student: userId }).sort({ paidAt: -1, createdAt: -1, _id: -1 }).lean(),
    ExtraHoursDeferredCharge.find({ student: userId })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursRequest.find({ student: userId })
      .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
      .lean(),
  ]);

  const requestById = new Map(requests.map((req) => [String(req._id), req]));

  const courseSummaryOf = (reqDoc) => {
    if (!reqDoc || !Array.isArray(reqDoc.courses) || reqDoc.courses.length === 0) return [];
    return reqDoc.courses.map((c) => ({
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
    }));
  };

  const termLabelOf = (reqDoc) => {
    const term = reqDoc?.term;
    if (term && typeof term === 'object' && term.academicYear) {
      return `${term.season} ${term.academicYear}`;
    }
    return null;
  };

  const paymentRecords = payments.map((payment) => {
    const reqDoc = requestById.get(String(payment.request));
    return {
      id: String(payment._id),
      recordType: 'payment',
      requestId: String(payment.request),
      termLabel: termLabelOf(reqDoc),
      courses: courseSummaryOf(reqDoc),
      totalHours: reqDoc?.totalHours ?? null,
      amount: payment.amount,
      currency: payment.currency || EXTRA_HOURS_CURRENCY,
      settlementOption: 'pay_now',
      settlementOptionLabel: 'Pay Now',
      channelLabel: formatPaymentChannel(payment.method, payment.cardLast4),
      status: formatPaymentStatus(payment.status),
      rawStatus: payment.status,
      reference: payment.transactionReference,
      date: payment.paidAt || payment.createdAt,
    };
  });

  const deferredRecords = deferredCharges.map((charge) => {
    const reqDoc = requestById.get(String(charge.request));
    return {
      id: String(charge._id),
      recordType: 'deferred_charge',
      requestId: String(charge.request),
      termLabel: termLabelOf(reqDoc),
      courses: courseSummaryOf(reqDoc),
      totalHours: reqDoc?.totalHours ?? null,
      amount: charge.amountDue,
      currency: charge.currency || EXTRA_HOURS_CURRENCY,
      settlementOption: 'next_installment',
      settlementOptionLabel: 'Add to Next University Installment',
      channelLabel: charge.installmentLabel || 'Next University Installment',
      status: formatDeferredStatus(charge.status),
      rawStatus: charge.status,
      reference: charge.deferredChargeReference,
      date: charge.confirmedAt || charge.createdAt,
    };
  });

  const allRecords = [...paymentRecords, ...deferredRecords].sort((a, b) => {
    const timeA = a.date ? new Date(a.date).getTime() : 0;
    const timeB = b.date ? new Date(b.date).getTime() : 0;
    return timeB - timeA;
  });

  return allRecords;
}
