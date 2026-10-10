import { apiClient } from './apiClient';

/**
 * User & Profile API Service
 * Encapsulates profile data fetching with strict self-access control.
 */
export const userService = {
  /**
   * Fetches the authenticated user's role-specific profile details.
   */
  async getMyProfile() {
    const response = await apiClient.get('/users/profile/me');
    return response.data;
  },
};
