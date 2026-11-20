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
  microsoft: {
    scopes: ['https://graph.microsoft.com/Calendars.ReadWrite', 'offline_access'],
    apiBaseUrl: 'https://graph.microsoft.com/v1.0',
  },
});

function providerConfig(provider) {
  if (provider === 'google') return env.googleCalendar;
  if (provider === 'microsoft') return env.microsoftCalendar;
  throw new AppError('Unsupported calendar provider.', 400);
}

function requireProviderConfig(provider) {
  const config = providerConfig(provider);
  const required = provider === 'google'
    ? [config.clientId, config.clientSecret, config.redirectUri]
    : [config.clientId, config.clientSecret, config.tenantId, config.redirectUri];
  if (required.some((value) => !value)) {
    throw new AppError(`Calendar OAuth is not configured for ${provider}.`, 503);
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
  const url = new URL(
    provider === 'google'
      ? details.authorizationUrl
      : `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/authorize`,
  );
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('response_mode', 'query');
  url.searchParams.set('scope', details.scopes.join(' '));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'consent');
  if (provider === 'google') url.searchParams.set('access_type', 'offline');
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

function tokenEndpoint(provider, config) {
  return provider === 'google'
    ? PROVIDERS.google.tokenUrl
    : `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`;
}

function tokenRequestValues(provider, config, values) {
  const common = {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
  };
  return provider === 'google'
    ? { ...common, ...values }
    : { ...common, scope: PROVIDERS.microsoft.scopes.join(' '), ...values };
}

export async function exchangeAuthorizationCode(provider, code, codeVerifier) {
  const config = requireProviderConfig(provider);
  const result = await postForm(
    tokenEndpoint(provider, config),
    tokenRequestValues(provider, config, {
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
    tokenEndpoint(provider, config),
    tokenRequestValues(provider, config, {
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
  if (response.status === 204 || response.status === 404) {
    return { status: response.status, data: null };
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new AppError('Calendar connection expired. Reconnect your calendar.', 401);
    throw new AppError('Calendar provider request failed. Please try syncing again.', 502);
  }
  return { status: response.status, data };
}
