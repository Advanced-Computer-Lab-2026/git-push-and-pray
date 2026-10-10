import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

/**
 * Signs a cryptographically secure JSON Web Token containing claims needed for role-based authorization.
 * 
 * Educational note:
 * Encoding 'id', 'role', and 'email' inside the token provides stateless access verification,
 * eliminating the overhead of querying the database on every subsequent API route guard.
 *
 * @param {object} payload - Claims object containing { id, role, email }.
 * @returns {string} Signed JWT string.
 */
export function generateToken(payload) {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

/**
 * Verifies a JWT against the application's secret key.
 *
 * @param {string} token - The JWT string received from request headers or cookie.
 * @returns {object} Decoded token payload.
 * @throws {Error} If token is invalid or expired.
 */
export function verifyToken(token) {
  return jwt.verify(token, env.jwtSecret);
}
