import { apiClient } from './apiClient';

/**
 * Authentication API Service
 * Encapsulates all authentication network operations with the backend.
 */
export const authService = {
  /**
   * Submits user credentials to authenticate and obtain a session.
   */
  async login(credentials) {
    const response = await apiClient.post('/auth/login', credentials);
    return response.data;
  },

  /**
   * Retrieves profile details for the currently authenticated session.
   */
  async getMe() {
    const response = await apiClient.get('/auth/me');
    return response.data;
  },

  /**
   * Dispatches logout signal to invalidate session.
   */
  async logout() {
    const response = await apiClient.post('/auth/logout');
    return response.data;
  },

  /**
   * Requests a one-time password (OTP) for password reset.
   */
  async forgotPassword(email) {
    const response = await apiClient.post('/auth/forgot-password', { email });
    return response.data;
  },

  /**
   * Verifies an OTP code entered by the user.
   */
  async verifyOtp(email, otp) {
    const response = await apiClient.post('/auth/verify-otp', { email, otp });
    return response.data;
  },

  /**
   * Submits a new password along with the verified OTP or reset token.
   */
  async resetPassword(payload) {
    const response = await apiClient.post('/auth/reset-password', payload);
    return response.data;
  },
};
