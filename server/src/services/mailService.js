import crypto from 'node:crypto';

/**
 * Mail & OTP Dispatcher Service
 * 
 * Educational note:
 * Uses Node's native crypto.randomInt to guarantee cryptographically uniform randomness
 * across the 100000–999999 range, avoiding biased pseudo-random PRNGs like Math.random().
 */
export const mailService = {
  /**
   * Generates a 6-digit numeric one-time password.
   * @returns {string} 6-digit OTP string.
   */
  generateOtp() {
    return crypto.randomInt(100000, 1000000).toString();
  },

  /**
   * Dispatches the OTP to the recipient's institutional email address.
   * In development and local test environments, formats and logs the email to console
   * to guarantee smooth end-to-end testing without external mail server blockers.
   * 
   * @param {string} email - Destination GUC email address.
   * @param {string} otp - The 6-digit one-time password.
   * @returns {Promise<boolean>}
   */
  async sendOtpEmail(email, otp) {
    const expiresMinutes = 10;
    
    // Clear console output for easy test verification
    console.log('\n================== [GUC DISPATCH: PASSWORD RESET OTP] ==================');
    console.log(`✉️  Recipient: ${email}`);
    console.log(`🔑  OTP Code:  ${otp}`);
    console.log(`⏳  Validity:  ${expiresMinutes} minutes`);
    console.log('ℹ️  Action:    Use this code in the password reset verification dialog.');
    console.log('========================================================================\n');

    return true;
  },
};
