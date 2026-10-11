import apiClient from './apiClient';

/**
 * Mail API client service (Requirement 13)
 * Provides frontend functions to interact with the institutional in-app mailbox.
 */
export const mailService = {
  /**
   * Retrieves all mails for the logged-in user, ordered newest first, along with total unread count.
   * @returns {Promise<{ mails: Array, unreadCount: number }>}
   */
  async getMails() {
    const response = await apiClient.get('/mails');
    const data = response.data;
    return {
      mails: data.mails || data.data?.mails || [],
      unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : (data.data?.unreadCount || 0),
    };
  },

  /**
   * Retrieves a single mail document by ID.
   * @param {string} id
   * @returns {Promise<Object>}
   */
  async getMail(id) {
    const response = await apiClient.get(`/mails/${id}`);
    return response.data.mail || response.data.data;
  },

  /**
   * Marks a specific mail as read.
   * @param {string} id
   * @returns {Promise<{ mail: Object, unreadCount: number }>}
   */
  async markMailRead(id) {
    const response = await apiClient.patch(`/mails/${id}/read`);
    const data = response.data;
    return {
      mail: data.mail || data.data?.mail,
      unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : (data.data?.unreadCount || 0),
    };
  },

  /**
   * Marks all unread mails for the authenticated user as read.
   * @returns {Promise<{ modifiedCount: number, unreadCount: number }>}
   */
  async markAllMailsRead() {
    const response = await apiClient.patch('/mails/mark-all-read');
    const data = response.data;
    return {
      modifiedCount: data.modifiedCount || data.data?.modifiedCount || 0,
      unreadCount: 0,
    };
  },

  /**
   * Quick polling endpoint for current unread count badge.
   * @returns {Promise<number>}
   */
  async getUnreadCount() {
    const response = await apiClient.get('/mails/unread-count');
    return response.data.unreadCount ?? response.data.data?.unreadCount ?? 0;
  },
};

export default mailService;
