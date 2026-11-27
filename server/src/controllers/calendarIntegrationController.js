import { createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { ROLES } from '../constants/roles.js';
import CalendarIntegration from '../models/CalendarIntegration.js';
import CalendarOAuthState from '../models/CalendarOAuthState.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import {
  assertCalendarTokenEncryptionConfigured,
  authorizationUrl,
  decryptCalendarTokens,
  encryptCalendarTokens,
  exchangeAuthorizationCode,
} from '../services/calendarProviderService.js';
import {
  getCalendarConnections,
  syncProcessedSchedule,
} from '../services/calendarSyncService.js';

const STATE_LIFETIME_MS = 10 * 60 * 1000;
const PROVIDERS = new Set(['google']);
const STATE_COOKIE = (provider) => `calendar_oauth_state_${provider}`;

function stateCookieOptions() {
  return {
    httpOnly: true,
    sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: STATE_LIFETIME_MS,
    path: '/api/calendar-integrations/providers',
  };
}

function clearStateCookie(res, provider) {
  const options = stateCookieOptions();
  delete options.maxAge;
  res.clearCookie(STATE_COOKIE(provider), options);
}

function redirectToProfile(res, params) {
  return res.redirect(303, `${env.clientUrl}/profile?${new URLSearchParams(params).toString()}`);
}

function assertProvider(provider) {
  if (!PROVIDERS.has(provider)) throw new AppError('Unsupported calendar provider.', 400);
  return provider;
}

function studentIdOf(user) {
  const id = String(user?._id ?? user?.id ?? '');
  if (!/^[0-9a-fA-F]{24}$/.test(id)) throw new AppError('Authenticated student ID is invalid.', 401);
  return id;
}

export async function startCalendarConnection(req, res, next) {
  try {
    const provider = assertProvider(req.params.provider);
    const userId = studentIdOf(req.user);
    const state = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    const url = authorizationUrl(provider, state, codeChallenge);
    assertCalendarTokenEncryptionConfigured();
    await CalendarOAuthState.create({
      _id: state,
      user: userId,
      provider,
      encryptedCodeVerifier: encryptCalendarTokens({ codeVerifier }),
      expiresAt: new Date(Date.now() + STATE_LIFETIME_MS),
    });
    res.cookie(STATE_COOKIE(provider), state, stateCookieOptions());
    return res.status(200).json({
      success: true,
      data: { provider, authorizationUrl: url },
    });
  } catch (error) {
    return next(error);
  }
}

export async function completeCalendarConnection(req, res, next) {
  let provider = null;
  let stateVerified = false;
  try {
    provider = assertProvider(req.params.provider);
    const state = String(req.query.state || '');
    const cookieState = req.headers.cookie
      ?.split(';')
      .map((item) => item.trim())
      .find((item) => item.startsWith(`${STATE_COOKIE(provider)}=`))
      ?.slice(`${STATE_COOKIE(provider)}=`.length);
    if (!state || !cookieState || state !== cookieState) {
      clearStateCookie(res, provider);
      throw new AppError('Calendar authorization state is invalid or missing.', 400);
    }

    const storedState = await CalendarOAuthState.findOneAndDelete({
      _id: state,
      provider,
      expiresAt: { $gt: new Date() },
    }).select('+encryptedCodeVerifier').lean();
    clearStateCookie(res, provider);
    if (!storedState) throw new AppError('Calendar authorization state is invalid or expired.', 400);
    stateVerified = true;
    if (req.query.error) {
      return redirectToProfile(res, { calendar: 'error', provider, code: 'denied' });
    }

    const user = await User.findById(storedState.user).select('role accountStatus').lean();
    if (!user || user.accountStatus !== 'active') {
      throw new AppError('The account linked to this authorization is no longer active.', 403);
    }
    if (![ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT].includes(user.role)) {
      throw new AppError('Only students can connect a personal calendar.', 403);
    }

    const code = String(req.query.code || '');
    if (!code) throw new AppError('Calendar authorization code is missing.', 400);
    const { codeVerifier } = decryptCalendarTokens(storedState.encryptedCodeVerifier);
    const tokens = await exchangeAuthorizationCode(provider, code, codeVerifier);
    const existing = await CalendarIntegration.findOne({ user: storedState.user, provider })
      .select('+encryptedTokens');
    if (!tokens.refreshToken && existing) {
      const previousTokens = decryptCalendarTokens(existing.encryptedTokens);
      tokens.refreshToken = previousTokens.refreshToken || null;
    }

    await CalendarIntegration.findOneAndUpdate(
      { user: storedState.user, provider },
      {
        $set: {
          encryptedTokens: encryptCalendarTokens(tokens),
          scopes: tokens.scopes,
          tokenExpiresAt: tokens.expiresAt,
        },
        $setOnInsert: { events: [] },
      },
      { upsert: true, new: true, runValidators: true },
    );
    return redirectToProfile(res, { calendar: 'connected', provider });
  } catch (error) {
    // Once the state is trusted the person is back in the browser, so send them to the
    // profile page with a message instead of a raw JSON error.
    if (stateVerified && error instanceof AppError) {
      return redirectToProfile(res, { calendar: 'error', provider, code: 'failed' });
    }
    return next(error);
  }
}

export async function listCalendarConnections(req, res, next) {
  try {
    return res.status(200).json({
      success: true,
      data: await getCalendarConnections(studentIdOf(req.user)),
    });
  } catch (error) {
    return next(error);
  }
}

export async function syncCalendar(req, res, next) {
  try {
    const provider = assertProvider(req.params.provider);
    const result = await syncProcessedSchedule(studentIdOf(req.user), provider);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

export function studentOnly(req, res, next) {
  const allowed = [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT];
  if (!allowed.includes(req.user?.role)) {
    return next(new AppError('Only students can connect a personal calendar.', 403));
  }
  return next();
}