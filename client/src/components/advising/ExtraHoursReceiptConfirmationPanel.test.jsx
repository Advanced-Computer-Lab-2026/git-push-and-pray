import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursReceiptConfirmationPanel from './ExtraHoursReceiptConfirmationPanel';
import {
  downloadSettlementDocumentPdf,
  getSettlementDocument,
} from '../../services/extraHoursReceiptConfirmationService';

vi.mock('../../services/extraHoursReceiptConfirmationService', () => ({
  getSettlementDocument: vi.fn(),
  downloadSettlementDocumentPdf: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ExtraHoursReceiptConfirmationPanel (Req 94)', () => {
  it('displays a Paid Receipt with payment method and transaction reference and downloads PDF', async () => {
    getSettlementDocument.mockResolvedValue({
      documentType: 'paid_receipt',
      documentTitle: 'Extra-Hours Payment Receipt',
      paymentMethod: 'wallet',
      paymentMethodLabel: 'Student Wallet',
      transactionReference: 'WLT-RCPT-1001',
      amountPaid: 4000,
      currency: 'EGP',
      paidAt: '2026-10-10T10:00:00.000Z',
    });
    downloadSettlementDocumentPdf.mockResolvedValue();

    render(
      <ExtraHoursReceiptConfirmationPanel
        request={{ id: 'req-paid', status: 'Paid', settlementStatus: 'paid' }}
      />,
    );

    expect(await screen.findByTestId('ehrc-doc-title')).toHaveTextContent('Extra-Hours Payment Receipt');
    expect(screen.getByText('Student Wallet')).toBeInTheDocument();
    expect(screen.getByText('WLT-RCPT-1001')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ehrc-download-btn'));
    await waitFor(() =>
      expect(downloadSettlementDocumentPdf).toHaveBeenCalledWith(
        'req-paid',
        'extra-hours-payment-receipt-WLT-RCPT-1001.pdf',
      ),
    );
  });

  it('displays a Deferred-Payment Confirmation with related installment, amount due, and confirmation date, and is NOT labelled as a paid receipt', async () => {
    getSettlementDocument.mockResolvedValue({
      documentType: 'deferred_confirmation',
      documentTitle: 'Deferred-Payment Confirmation',
      relatedInstallment: 'Next University Installment (Spring 2026/2027)',
      amountDue: 3200,
      currency: 'EGP',
      confirmationDate: '2026-10-11T10:00:00.000Z',
      deferredChargeReference: 'DEF-CONF-2002',
    });
    downloadSettlementDocumentPdf.mockResolvedValue();

    render(
      <ExtraHoursReceiptConfirmationPanel
        request={{
          id: 'req-def',
          status: 'Deferred to Next Installment',
          settlementStatus: 'deferred',
        }}
      />,
    );

    expect(await screen.findByTestId('ehrc-doc-title')).toHaveTextContent('Deferred-Payment Confirmation');
    expect(screen.getByTestId('ehrc-doc-badge')).toHaveTextContent('Deferred-Payment Confirmation');
    expect(screen.queryByText(/Paid Receipt/i)).not.toBeInTheDocument();
    expect(screen.getByText('Next University Installment (Spring 2026/2027)')).toBeInTheDocument();
    expect(screen.getByText('DEF-CONF-2002')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('ehrc-download-btn'));
    await waitFor(() =>
      expect(downloadSettlementDocumentPdf).toHaveBeenCalledWith(
        'req-def',
        'extra-hours-deferred-payment-confirmation-DEF-CONF-2002.pdf',
      ),
    );
  });
});
