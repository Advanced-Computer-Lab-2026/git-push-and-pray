export const formatPaymentStatus = (status) => {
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

export const formatDeferredStatus = (status) => {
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

export const formatPaymentChannel = (method, cardLast4) => {
  if (method === 'wallet') return 'Student Wallet';
  if (method === 'gateway') {
    return cardLast4 ? `Payment Gateway (•••• ${cardLast4})` : 'Payment Gateway';
  }
  return 'Immediate Payment';
};
