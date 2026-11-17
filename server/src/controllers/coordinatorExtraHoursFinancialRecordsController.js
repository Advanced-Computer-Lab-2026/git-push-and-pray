import {
  exportCoordinatorExtraHoursFinancialRecords,
  listCoordinatorExtraHoursFinancialRecords,
} from '../services/coordinatorExtraHoursFinancialRecordsService.js';
import { success } from '../utils/apiResponse.js';

export async function listFinancialRecords(req, res, next) {
  try {
    const records = await listCoordinatorExtraHoursFinancialRecords();
    return success(res, { records }, 'Extra-hours financial records retrieved');
  } catch (error) {
    return next(error);
  }
}

export async function exportFinancialRecords(req, res, next) {
  try {
    const { csv, filename } = await exportCoordinatorExtraHoursFinancialRecords(req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
}
