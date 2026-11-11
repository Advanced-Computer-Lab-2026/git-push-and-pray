import { apiClient } from './apiClient';

// Req 94: View and download a payment receipt or deferred-payment confirmation.
export async function getSettlementDocument(requestId) {
  const { data } = await apiClient.get(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/settlement-document`,
  );
  return data.data.document;
}

export async function downloadSettlementDocumentPdf(requestId, fallbackFilename = 'settlement-document.pdf') {
  let blob;
  try {
    const response = await apiClient.get(
      `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/settlement-document/pdf`,
      { responseType: 'blob' },
    );
    blob = response.data;
  } catch (error) {
    const text = await error.response?.data?.text?.().catch(() => '');
    let message = '';
    try {
      message = JSON.parse(text || '{}').message;
    } catch {
      message = '';
    }
    throw new Error(message || 'Could not download the document PDF.');
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
