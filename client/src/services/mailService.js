import apiClient from './apiClient';

/**
 * Mail API client service (Requirements 13 & 118 + User-to-User Institutional Email)
 * Provides frontend functions to interact with the institutional in-app mailbox.
 */
export const mailService = {
  /**
   * Retrieves all inbox and sent mails for the logged-in user, ordered newest first,
   * along with total unread count.
   * @returns {Promise<{ mails: Array, sentMails: Array, unreadCount: number }>}
   */
  async getMails() {
    const response = await apiClient.get('/mails');
    const data = response.data;
    return {
      mails: data.mails || data.data?.mails || [],
      sentMails: data.sentMails || data.data?.sentMails || [],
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
   * Lists database users who can receive institutional emails.
   * @param {Object} [params] - { q, role }
   * @returns {Promise<Array>}
   */
  async getRecipients(params = {}) {
    const response = await apiClient.get('/mails/recipients', { params });
    return response.data.recipients || response.data.data?.recipients || [];
  },

  /**
   * Composes and sends an email to one or more users in the database.
   * @param {Object} payload - { to, subject, body, parentMailId }
   * @returns {Promise<Object>}
   */
  async sendMail(payload) {
    const response = await apiClient.post('/mails', payload);
    return response.data;
  },

  /**
   * Evaluates completed terms and dispatches Req 118 probation warning emails.
   * @param {string} [termId]
   * @returns {Promise<Object>}
   */
  async evaluateProbationWarnings(termId) {
    const response = await apiClient.post('/mails/probation-warnings/evaluate', termId ? { termId } : {});
    return response.data;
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
