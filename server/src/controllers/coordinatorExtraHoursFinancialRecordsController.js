import { exportCoordinatorExtraHoursFinancialRecords } from '../services/coordinatorExtraHoursFinancialRecordsService.js';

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
