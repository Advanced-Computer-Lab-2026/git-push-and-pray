import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const PROVIDERS = Object.freeze({
  google: {
    scopes: ['https://www.googleapis.com/auth/calendar.events'],
    authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    apiBaseUrl: 'https://www.googleapis.com/calendar/v3',
  },
});

function providerConfig(provider) {
  if (provider === 'google') return env.googleCalendar;
  throw new AppError('Unsupported calendar provider.', 400);
}

function requireProviderConfig(provider) {
  const config = providerConfig(provider);
  if ([config.clientId, config.clientSecret, config.redirectUri].some((value) => !value)) {
    throw new AppError(
      'Google Calendar OAuth is not configured. Set GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET, and GOOGLE_CALENDAR_REDIRECT_URI in server/.env.',
      503,
    );
  }
  return config;
}

function encryptionKey(value = env.calendarTokenEncryptionKey) {
  const key = Buffer.from(value, 'base64');
  if (!value || key.length !== 32) {
    throw new AppError('Calendar token encryption is not configured correctly.', 503);
  }
  return key;
}

export function assertCalendarTokenEncryptionConfigured() {
  encryptionKey();
}

export function encryptCalendarTokens(tokens, key = env.calendarTokenEncryptionKey) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(key), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(tokens), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
}

export function decryptCalendarTokens(encrypted, key = env.calendarTokenEncryptionKey) {
  const payload = Buffer.from(encrypted, 'base64');
  if (payload.length < 29) throw new AppError('Stored calendar credentials are invalid.', 500);
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(key), iv);
    decipher.setAuthTag(authTag);
    return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Stored calendar credentials could not be decrypted.', 500);
  }
}

export function authorizationUrl(provider, state, codeChallenge) {
  const config = requireProviderConfig(provider);
  const details = PROVIDERS[provider];
  const url = new URL(details.authorizationUrl);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', details.scopes.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('access_type', 'offline');
  return url.toString();
}

async function postForm(url, values) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(values),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AppError('Calendar provider authorization failed. Please reconnect and try again.', 502);
  }
  return data;
}

function tokenRequestValues(config, values) {
  return {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    ...values,
  };
}

export async function exchangeAuthorizationCode(provider, code, codeVerifier) {
  const config = requireProviderConfig(provider);
  const result = await postForm(
    PROVIDERS.google.tokenUrl,
    tokenRequestValues(config, {
      code,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code',
    }),
  );
  if (!result.access_token) throw new AppError('Calendar provider returned no access token.', 502);
  return {
    accessToken: result.access_token,
    refreshToken: result.refresh_token || null,
    expiresAt: result.expires_in ? new Date(Date.now() + Number(result.expires_in) * 1000) : null,
    scopes: String(result.scope || '').split(' ').filter(Boolean),
  };
}

export async function refreshCalendarTokens(provider, refreshToken) {
  const config = requireProviderConfig(provider);
  if (!refreshToken) throw new AppError('Calendar connection expired. Reconnect your calendar.', 401);
  const result = await postForm(
    PROVIDERS.google.tokenUrl,
    tokenRequestValues(config, {
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  );
  if (!result.access_token) throw new AppError('Calendar provider returned no access token.', 502);
  return {
    accessToken: result.access_token,
    refreshToken: result.refresh_token || refreshToken,
    expiresAt: result.expires_in ? new Date(Date.now() + Number(result.expires_in) * 1000) : null,
    scopes: String(result.scope || '').split(' ').filter(Boolean),
  };
}

export async function calendarApiRequest(provider, accessToken, method, path, body) {
  const baseUrl = PROVIDERS[provider]?.apiBaseUrl;
  if (!baseUrl) throw new AppError('Unsupported calendar provider.', 400);
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  // Google answers 410 Gone for an event the person deleted from their calendar; treat it as missing.
  if (response.status === 204 || response.status === 404 || response.status === 410) {
    return { status: response.status === 410 ? 404 : response.status, data: null };
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new AppError('Calendar connection expired. Reconnect your calendar.', 401);
    throw new AppError('Calendar provider request failed. Please try syncing again.', 502);
  }
  return { status: response.status, data };
}