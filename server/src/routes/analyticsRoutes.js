import { Router } from 'express';
import { ROLES } from '../constants/roles.js';
import {
  exportAnalytics,
  getDemandSupply,
  getFillRates,
  getHotspots,
  getRecommendations,
  getSummary,
  getUtilization,
} from '../controllers/analyticsController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';

const router = Router();
const staffAnalyticsAuth = [requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];

router.get('/utilization', ...staffAnalyticsAuth, getUtilization);
router.get('/fill-rates', ...staffAnalyticsAuth, getFillRates);
router.get('/demand-supply', ...staffAnalyticsAuth, getDemandSupply);
router.get('/hotspots', ...staffAnalyticsAuth, getHotspots);
router.get('/recommendations', ...staffAnalyticsAuth, getRecommendations);
router.get('/summary', ...staffAnalyticsAuth, getSummary);
router.get('/export', ...staffAnalyticsAuth, exportAnalytics);

export default router;
