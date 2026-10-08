import { errorResponse, success } from '../utils/apiResponse.js';
import { ROLES } from '../constants/roles.js';
import { findUserByIdentifier, getFallbackUsers } from '../services/studentDirectoryService.js';

export async function updateAccountStatus(req, res) {
  try {
    const { id } = req.params;
    const { accountStatus } = req.body || {};

    if (!req.user || req.user.role !== ROLES.ADMINISTRATOR) {
      return errorResponse(res, 'Only administrators can change account status.', 403);
    }

    if (!id) {
      return errorResponse(res, 'User identifier is required.', 400);
    }

    if (!accountStatus || !['active', 'inactive'].includes(accountStatus)) {
      return errorResponse(res, 'Account status must be either "active" or "inactive".', 400);
    }

    let targetUser = await findUserByIdentifier(id);
    if (!targetUser && process.env.MONGODB_URI) {
      return errorResponse(res, 'User not found.', 404);
    }

    if (!targetUser) {
      targetUser = getFallbackUsers().find((user) => String(user._id || user.id) === String(id) || user.email.toLowerCase() === String(id).toLowerCase());
    }

    if (!targetUser) {
      return errorResponse(res, 'User not found.', 404);
    }

    targetUser.accountStatus = accountStatus;

    return success(res, {
      id: targetUser._id || targetUser.id,
      email: targetUser.email,
      accountStatus,
    }, `User account status updated to ${accountStatus}.`);
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to update account status.', 500);
  }
}
