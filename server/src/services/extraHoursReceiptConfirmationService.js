import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { presentApprovedRequest } from './extraHoursRequestService.js';

/**
 * Req 94: An Advising Student views and downloads a payment receipt or deferred-payment confirmation.
 *
 * Rules:
 * - A paid receipt includes the payment method and transaction reference.
 * - A deferred-payment confirmation includes the related installment, amount due and confirmation date
 *   and MUST NOT be labelled as a paid receipt.
 */

const formatPaymentMethod = (method, cardLast4) => {
  if (method === 'wallet') return 'Student Wallet';
  if (method === 'gateway') {
    return cardLast4 ? `Third-Party Payment Gateway (Card ending ${cardLast4})` : 'Third-Party Payment Gateway';
  }
  return method || 'Payment';
};

const formatDateText = (date) => {
  if (!date) return '—';
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toISOString().slice(0, 10);
};

export async function getSettlementDocumentForStudent(userId, requestId) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const request = await ExtraHoursRequest.findOne({
    _id: requestId,
    student: userId,
    coordinatorDecision: { $in: [COORDINATOR_DECISIONS.APPROVED, 'Approved', 'approved'] },
  })
    .populate('advisor', 'fullName email')
    .populate('decidedBy', 'fullName email')
    .populate('term', 'academicYear season')
    .lean();

  if (!request) {
    throw new AppError('Approved extra-hours request not found.', 404);
  }

  const [studentUser, studentProfile] = await Promise.all([
    User.findById(userId).select('fullName email').lean(),
    StudentProfile.findById(request.studentProfile).select('studentId major currentSemester').lean(),
  ]);

  const presented = presentApprovedRequest(request);
  const studentSummary = {
    fullName: studentUser?.fullName || 'Advising Student',
    email: studentUser?.email || '',
    studentId: studentProfile?.studentId || '—',
    major: studentProfile?.major || '—',
    currentSemester: studentProfile?.currentSemester ?? null,
  };

  // Case 1: Paid receipt
  if (
    request.status === EXTRA_HOURS_STATUSES.PAID ||
    request.settlementStatus === SETTLEMENT_STATUSES.PAID
  ) {
    const payment = await ExtraHoursPayment.findOne({
      request: request._id,
      student: userId,
      status: 'paid',
    })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean();

    const method = payment?.method || 'wallet';
    const cardLast4 = payment?.cardLast4 || null;
    const transactionReference =
      payment?.transactionReference || `PAID-${String(request._id).slice(-6).toUpperCase()}`;
    const paidAt = payment?.paidAt || payment?.createdAt || request.updatedAt || request.decidedAt;
    const amountPaid = payment?.amount ?? presented.totalCost;

    return {
      documentType: 'paid_receipt',
      documentTitle: 'Extra-Hours Payment Receipt',
      requestId: presented.id,
      student: studentSummary,
      term: presented.term,
      courses: presented.courses,
      totalHours: presented.totalHours,
      currency: presented.currency || EXTRA_HOURS_CURRENCY,
      paymentMethod: method,
      paymentMethodLabel: formatPaymentMethod(method, cardLast4),
      cardLast4,
      transactionReference,
      amountPaid,
      paidAt,
    };
  }

  // Case 2: Deferred-payment confirmation (MUST NOT be labelled as a paid receipt)
  if (
    request.status === EXTRA_HOURS_STATUSES.DEFERRED ||
    request.settlementStatus === SETTLEMENT_STATUSES.DEFERRED
  ) {
    const deferredCharge = await ExtraHoursDeferredCharge.findOne({
      request: request._id,
      student: userId,
    })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean();

    const defaultInstallmentLabel = presented.term?.label
      ? `Next University Installment (${presented.term.label})`
      : 'Next University Installment';

    const relatedInstallment = deferredCharge?.installmentLabel || defaultInstallmentLabel;
    const amountDue = deferredCharge?.amountDue ?? presented.totalCost;
    const confirmationDate =
      deferredCharge?.confirmedAt ||
      deferredCharge?.createdAt ||
      request.updatedAt ||
      request.decidedAt;
    const deferredChargeReference =
      deferredCharge?.deferredChargeReference || `DEF-${String(request._id).slice(-6).toUpperCase()}`;

    return {
      documentType: 'deferred_confirmation',
      documentTitle: 'Deferred-Payment Confirmation',
      requestId: presented.id,
      student: studentSummary,
      term: presented.term,
      courses: presented.courses,
      totalHours: presented.totalHours,
      currency: presented.currency || EXTRA_HOURS_CURRENCY,
      relatedInstallment,
      amountDue,
      confirmationDate,
      deferredChargeReference,
    };
  }

  throw new AppError(
    'A payment receipt or deferred-payment confirmation is only available after the request has been paid or deferred.',
    409,
  );
}

export function streamSettlementDocumentPdf(docData, res) {
  const isPaid = docData.documentType === 'paid_receipt';
  const filename = isPaid
    ? `extra-hours-payment-receipt-${docData.transactionReference}.pdf`
    : `extra-hours-deferred-payment-confirmation-${docData.deferredChargeReference}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  // Disable compression on PDF text streams so contents are human-readable & testable
  const pdf = new PDFDocument({
    margin: 50,
    compress: false,
    info: {
      Title: docData.documentTitle,
      Subject: docData.documentTitle,
    },
  });
  pdf.pipe(res);

  pdf.font('Helvetica-Bold').fontSize(18).text(docData.documentTitle, { align: 'center' });
  pdf.moveDown(0.5);

  pdf.font('Helvetica').fontSize(10).text('German University in Cairo - Advising Extra Credit Hours', {
    align: 'center',
  });
  pdf.moveDown(1.2);

  pdf.font('Helvetica-Bold').fontSize(12).text('Student Information');
  pdf.moveDown(0.3);
  pdf.font('Helvetica').fontSize(10);
  pdf.text(`Student Name: ${docData.student.fullName}`);
  pdf.text(`Student ID: ${docData.student.studentId}`);
  pdf.text(`Major: ${docData.student.major}`);
  if (docData.term?.label) {
    pdf.text(`Academic Term: ${docData.term.label}`);
  }
  pdf.moveDown(1);

  if (isPaid) {
    pdf.font('Helvetica-Bold').fontSize(12).text('Paid Receipt Details');
    pdf.moveDown(0.3);
    pdf.font('Helvetica').fontSize(10);
    pdf.text(`Payment Method: ${docData.paymentMethodLabel}`);
    pdf.text(`Transaction Reference: ${docData.transactionReference}`);
  } else {
    pdf.font('Helvetica-Bold').fontSize(12).text('Deferred-Payment Confirmation Details');
    pdf.moveDown(0.3);
    pdf.font('Helvetica').fontSize(10);
    pdf.text(`Related Installment: ${docData.relatedInstallment}`);
    pdf.text(`Amount Due: ${docData.currency} ${Number(docData.amountDue).toFixed(2)}`);
    pdf.text(`Confirmation Date: ${formatDateText(docData.confirmationDate)}`);
  }

  pdf.moveDown(1);
  pdf.font('Helvetica-Bold').fontSize(12).text('Approved Extra-Hours Courses');
  pdf.moveDown(0.3);
  pdf.font('Helvetica').fontSize(10);
  for (const course of docData.courses || []) {
    pdf.text(
      `${course.code} - ${course.name} | Credit Hours: ${course.creditHours} | Price per Hour: ${docData.currency} ${Number(course.pricePerHour).toFixed(2)} | Subtotal: ${docData.currency} ${Number(course.subtotal).toFixed(2)}`,
    );
  }
  pdf.moveDown(0.5);
  const totalCostValue = Number(isPaid ? docData.amountPaid : docData.amountDue).toFixed(2);
  pdf.font('Helvetica-Bold').text(`Total Extra Hours: ${docData.totalHours}`);
  pdf.font('Helvetica-Bold').text(`Total Cost: ${docData.currency} ${totalCostValue}`);

  pdf.end();
}
