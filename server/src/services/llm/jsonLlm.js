import { env as appEnv } from '../../config/env.js'; // also loads server/.env

/**
 * Shared JSON client for the hosted LLM used by the Peer Tutor Program and the "Do it for me"
 * assistant. (The "Ask the Advisor" chatbot keeps its own local Ollama client.)
 *
 * The provider can prefer the hosted API, prefer local Ollama, or automatically prefer Ollama
 * when it is available. The hosted default is Pollinations.ai, an OpenAI-compatible API that
 * needs no account, no API key and no local install.
 * Any OpenAI-compatible provider can be used instead through server/.env:
 *   LLM_PROVIDER  api | ollama | auto      (default: api)
 *   LLM_URL      full chat-completions URL   (PEER_TUTOR_LLM_URL is still accepted)
 *   LLM_MODEL    model name                  (PEER_TUTOR_LLM_MODEL)
 *   LLM_API_KEY  optional bearer key         (PEER_TUTOR_LLM_API_KEY)
 *
 * The local provider uses the same Ollama server and model as "Ask the Advisor" (OLLAMA_BASE_URL,
 * OLLAMA_MODEL, OLLAMA_ENABLED). Either provider falls back to the other when unavailable.
 */
const env = (name, fallback) => process.env[`LLM_${name}`] || process.env[`PEER_TUTOR_LLM_${name}`] || fallback;
export const llmConfig = () => {
  const provider = env('PROVIDER', 'api').toLowerCase();
  if (!['api', 'ollama', 'auto'].includes(provider)) throw new Error('LLM_PROVIDER must be api, ollama, or auto.');
  return {
    provider,
    url: env('URL', 'https://text.pollinations.ai/openai'),
    model: env('MODEL', 'openai'),
    apiKey: env('API_KEY', ''),
    timeoutMs: Number(env('TIMEOUT_MS', 90000)),
    attempts: Math.max(1, Number(env('ATTEMPTS', 3))),
  };
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function httpJson(system, user, { timeoutMs }) {
  const { url, model, apiKey } = llmConfig();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(apiKey && { Authorization: `Bearer ${apiKey}` }) },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    let message = detail;
    try {
      message = JSON.parse(detail).error?.message || detail;
    } catch {
      // not JSON: keep the raw text
    }
    throw Object.assign(new Error(`LLM returned HTTP ${response.status}: ${String(message).slice(0, 200)}`), { status: response.status });
  }
  const body = await response.json();
  const content = String(body.choices?.[0]?.message?.content || '').replace(/^```(?:json)?\s*|\s*```$/g, '');
  return JSON.parse(content);
}

// ---- Local model (Ollama) ----
const contextSize = (system, user, maxTokens) => {
  const needed = Math.ceil((system.length + user.length) / 3) + maxTokens + 512;
  return Math.min(32768, Math.max(8192, 2 ** Math.ceil(Math.log2(needed))));
};

async function ollamaJson(system, user, { timeoutMs, maxTokens = 2048 }) {
  const { baseUrl, model } = appEnv.ollama;
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      keep_alive: '30m',
      // The context grows with the prompt (≈3 chars a token) so large evidence is never cut off;
      // the num_predict cap stops runaway replies.
      options: { temperature: 0.2, num_ctx: contextSize(system, user, maxTokens), num_predict: maxTokens },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    // Interactive callers stay within OLLAMA_TIMEOUT_MS; background jobs (practice tests) pass a longer one.
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw Object.assign(new Error(`Local model returned HTTP ${response.status}`), { status: response.status });
  const body = await response.json();
  return JSON.parse(String(body.message?.content || '').replace(/^```(?:json)?\s*|\s*```$/g, ''));
}

let localTransport = ollamaJson;
let localCheck = { at: 0, ok: false };
/** Tests replace the local model too; pass nothing to restore. */
export function setLocalLlmTransport(fn) {
  localTransport = fn || ollamaJson;
  localCheck = { at: 0, ok: false };
}

/** True when Ollama is running and has the configured model (checked at most every 30 s). */
export async function localModelReady() {
  if (localTransport !== ollamaJson) return true; // a test fake
  if (transport !== httpJson || !appEnv.ollama.enabled) return false; // tests never reach a real local model
  if (Date.now() - localCheck.at < 30_000) return localCheck.ok;
  let ok = false;
  try {
    const response = await fetch(`${appEnv.ollama.baseUrl}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const { models = [] } = response.ok ? await response.json() : {};
    const wanted = appEnv.ollama.model;
    ok = models.some((m) => m.name === wanted || m.name === `${wanted}:latest` || m.model === wanted);
  } catch {
    ok = false;
  }
  localCheck = { at: Date.now(), ok };
  return ok;
}

/** Runs the request on the local model; null when it is not available or its answer is unusable. */
export async function askLocal(system, user, parse, options) {
  if (options.local === false || !(await localModelReady())) return null;
  try {
    const timeoutMs = options.localTimeoutMs ?? Math.min(options.timeoutMs ?? 45000, appEnv.ollama.timeoutMs);
    const value = parse(await localTransport(system, user, { timeoutMs, maxTokens: options.maxTokens }));
    if (options.meta) options.meta.provider = 'local';
    return { value };
  } catch {
    localCheck = { at: 0, ok: false }; // look again next time
    return null;
  }
}

let transport = httpJson;
/** Tests replace the HTTP call with a fake: fn(system, user) -> parsed JSON. Pass nothing to restore. */
export function setLlmTransport(fn) {
  transport = fn || httpJson;
}
export const usingRealLlm = () => transport === httpJson;

// The keyless free tier allows one reply every 45 s per IP, and every user shares the server's IP.
// LLM calls therefore run one at a time, spaced out on the keyless tier, and honour "Retry after Ns".
const FREE_TIER_SPACING_MS = 46_000;
const RATE_LIMIT_STATUSES = new Set([402, 429]);
let queue = Promise.resolve();
let lastReplyAt = 0;
let inFlight = 0;

/** Seconds until the keyless free tier can answer again (0 when it can answer now, or a key is set). */
export function secondsUntilFree() {
  if (llmConfig().apiKey || transport !== httpJson) return 0;
  const wait = Math.max(0, lastReplyAt + FREE_TIER_SPACING_MS - Date.now());
  return inFlight ? Math.max(Math.ceil(wait / 1000), 5) : Math.ceil(wait / 1000);
}

const busyError = (seconds) => Object.assign(new Error('The AI model is busy.'), { code: 'LLM_BUSY', retryIn: seconds });

function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

function retryDelay(error, attempt) {
  const hinted = Number(/retry after (\d+)\s*s/i.exec(error.message || '')?.[1]);
  if (Number.isFinite(hinted) && hinted > 0) return (hinted + 1) * 1000;
  return RATE_LIMIT_STATUSES.has(error.status) ? FREE_TIER_SPACING_MS : attempt * 3000;
}

/**
 * Calls the LLM and runs `parse` on its JSON. Retries on network errors, rate limits,
 * server errors and invalid output; other client errors (e.g. a wrong key) fail at once.
 * options: { attempts, timeoutMs } override the configured values (interactive callers use fewer);
 * noWait: true fails at once with code LLM_BUSY instead of queueing behind the free-tier limit;
 * local: false never uses the local model; preferHosted: true waits for the hosted model when it is
 * busy and uses the local model only if the hosted one fails; maxTokens caps a local reply's length;
 * localTimeoutMs overrides the local model's timeout for long background jobs;
 * meta: an object that receives { provider: 'hosted'|'local' }.
 * When the hosted model is busy or fails, the local model answers if it is running.
 */
export async function askJson(system, user, parse, options = {}) {
  const { provider } = llmConfig();
  let localAttempted = false;
  // LLM_PROVIDER=ollama means the local model always answers first, even for preferHosted jobs.
  if ((!options.preferHosted || provider === 'ollama') && provider !== 'api') {
    localAttempted = true;
    const local = await askLocal(system, user, parse, options);
    if (local) return local.value;
  }

  const seconds = secondsUntilFree();
  if (seconds > 0 && !options.preferHosted) {
    if (!localAttempted) {
      localAttempted = true;
      const local = await askLocal(system, user, parse, options);
      if (local) return local.value;
    }
    if (options.noWait) throw busyError(seconds);
  }
  try {
    return await askHosted(system, user, parse, options);
  } catch (error) {
    if (!localAttempted) {
      const local = await askLocal(system, user, parse, options);
      if (local) return local.value;
    }
    throw error;
  }
}

function askHosted(system, user, parse, options) {
  inFlight += 1;
  return enqueue(async () => {
    const config = llmConfig();
    const attempts = options.attempts ?? config.attempts;
    const timeoutMs = options.timeoutMs ?? config.timeoutMs;
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (!config.apiKey && transport === httpJson) await wait(Math.max(0, lastReplyAt + FREE_TIER_SPACING_MS - Date.now()));
      try {
        const raw = await transport(system, user, { timeoutMs });
        if (transport === httpJson) lastReplyAt = Date.now();
        const value = parse(raw);
        if (options.meta) options.meta.provider = 'hosted';
        return value;
      } catch (error) {
        lastError = error;
        const retryable = !error.status || error.status >= 500 || RATE_LIMIT_STATUSES.has(error.status);
        if (options.noWait && RATE_LIMIT_STATUSES.has(error.status)) {
          // Another app on this network used the free reply: report busy rather than wait.
          lastReplyAt = Date.now() - FREE_TIER_SPACING_MS + retryDelay(error, attempt);
          throw busyError(Math.ceil(retryDelay(error, attempt) / 1000));
        }
        if (!retryable || attempt === attempts) break;
        await wait(retryDelay(error, attempt));
      }
    }
    throw lastError;
  }).finally(() => { inFlight -= 1; });
}
