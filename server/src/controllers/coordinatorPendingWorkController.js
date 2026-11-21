import { getCoordinatorPendingWork } from '../services/coordinatorPendingWorkService.js';
import { success } from '../utils/apiResponse.js';

export async function getPendingWork(req, res, next) {
  try {
    return success(res, await getCoordinatorPendingWork(), 'Coordinator pending work retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}
