import { success } from '../utils/apiResponse.js';
import {
  exportAnalyticsCsv,
  getDemandSupplyAnalytics,
  getFillRatesAnalytics,
  getHotspotsAnalytics,
  getRecommendationsAnalytics,
  getSummaryAnalytics,
  getUtilizationAnalytics,
} from '../services/analyticsService.js';

export async function getUtilization(req, res, next) {
  try {
    return success(res, await getUtilizationAnalytics(req.query), 'Room utilization analytics loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function getFillRates(req, res, next) {
  try {
    return success(res, await getFillRatesAnalytics(req.query), 'Offering fill-rate analytics loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function getDemandSupply(req, res, next) {
  try {
    return success(res, await getDemandSupplyAnalytics(req.query), 'Demand vs supply analytics loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function getHotspots(req, res, next) {
  try {
    return success(res, await getHotspotsAnalytics(req.query), 'Request hotspots analytics loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function getRecommendations(req, res, next) {
  try {
    return success(res, await getRecommendationsAnalytics(req.query), 'Analytics recommendations loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function getSummary(req, res, next) {
  try {
    return success(res, await getSummaryAnalytics(req.query), 'Analytics summary loaded.');
  } catch (error) {
    return next(error);
  }
}

export async function exportAnalytics(req, res, next) {
  try {
    const { csv, filename } = await exportAnalyticsCsv(req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
}
