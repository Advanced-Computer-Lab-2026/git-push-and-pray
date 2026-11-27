import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import {
  downloadExtraHoursFinancialRecords,
  getExtraHoursFinancialRecords,
} from './extraHoursFinancialRecordsService';

vi.mock('./apiClient', () => ({
  apiClient: { get: vi.fn() },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('extraHoursFinancialRecordsService', () => {
  it('loads the financial records shown in the UI', async () => {
    const records = [{ id: 'payment-1', reference: 'WLT-123' }];
    apiClient.get.mockResolvedValue({ data: { data: { records } } });

    await expect(getExtraHoursFinancialRecords()).resolves.toEqual(records);
    expect(apiClient.get).toHaveBeenCalledWith('/extra-hours-requests/financial-records');
  });

  it('downloads the Req 99 search-matched CSV', async () => {
    apiClient.get.mockResolvedValue({
      data: new Blob(['records'], { type: 'text/csv' }),
      headers: {
        'content-disposition': 'attachment; filename="extra-hours-financial-records-2026-11-18.csv"',
      },
    });
    const createObjectURL = vi.fn(() => 'blob:records');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const filename = await downloadExtraHoursFinancialRecords('  DEF-REF-123  ');

    expect(apiClient.get).toHaveBeenCalledWith('/extra-hours-requests/financial-records/export', {
      params: { search: 'DEF-REF-123' },
      responseType: 'blob',
    });
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:records');
    expect(filename).toBe('extra-hours-financial-records-2026-11-18.csv');
  });

  it('exports all financial records when the search is blank', async () => {
    apiClient.get.mockResolvedValue({
      data: new Blob(['records'], { type: 'text/csv' }),
      headers: { 'content-disposition': 'attachment; filename="all-records.csv"' },
    });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:records'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await downloadExtraHoursFinancialRecords('  ');

    expect(apiClient.get).toHaveBeenCalledWith('/extra-hours-requests/financial-records/export', {
      params: {},
      responseType: 'blob',
    });
  });

  it('passes all applied Records tab filters to the CSV export', async () => {
    apiClient.get.mockResolvedValue({
      data: new Blob(['records'], { type: 'text/csv' }),
      headers: { 'content-disposition': 'attachment; filename="filtered-records.csv"' },
    });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:records'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await downloadExtraHoursFinancialRecords({
      search: '  58-60001  ',
      from: '2026-10-01',
      to: '2026-10-31',
      settlementOption: 'pay_now',
      status: 'Paid',
    });

    expect(apiClient.get).toHaveBeenCalledWith('/extra-hours-requests/financial-records/export', {
      params: {
        search: '58-60001',
        from: '2026-10-01',
        to: '2026-10-31',
        settlementOption: 'pay_now',
        status: 'Paid',
      },
      responseType: 'blob',
    });
  });

  it('surfaces JSON error messages returned as blobs', async () => {
    apiClient.get.mockRejectedValue({
      response: {
        data: new Blob([JSON.stringify({ message: 'Search must be a string.' })], {
          type: 'application/json',
        }),
      },
    });

    await expect(downloadExtraHoursFinancialRecords('x')).rejects.toThrow('Search must be a string.');
  });
});
