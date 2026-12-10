import { env } from '../../config/env.js';

/**
 * Feature 2: client for a local Ollama server (https://ollama.com), using its /api/chat
 * endpoint with tool calling. Uses Node's built-in fetch, so no extra package and no API key.
 * Every provider-specific detail lives in this file.
 */

export class LlmUnavailableError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'LlmUnavailableError';
    this.cause = cause;
  }
}

function parseArguments(raw) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw || '{}'));
  } catch {
    return {};
  }
}

export function createOllamaClient({
  baseUrl = env.ollama.baseUrl,
  model = env.ollama.model,
  timeoutMs = env.ollama.timeoutMs,
  enabled = env.ollama.enabled,
  fetchImpl = globalThis.fetch,
} = {}) {
  async function post(path, body, timeout) {
    if (!enabled) throw new LlmUnavailableError('The local language model is turned off (OLLAMA_ENABLED=false).');
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      throw new LlmUnavailableError(`Could not reach Ollama at ${baseUrl}.`, error);
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new LlmUnavailableError(`Ollama returned ${response.status}: ${text.slice(0, 200)}`);
    }
    return response.json();
  }

  return {
    provider: 'ollama',
    model,

    /**
     * Sends a conversation and returns { content, toolCalls: [{ name, arguments }] }.
     * `messages` use the Ollama format: { role: 'system'|'user'|'assistant'|'tool', content, tool_calls?, tool_name? }.
     */
    async chat({ messages, tools = undefined, temperature = 0.2, maxTokens = 350 }) {
      const data = await post(
        '/api/chat',
        {
          model,
          messages,
          ...(tools?.length ? { tools } : {}),
          stream: false,
          keep_alive: '30m',
          options: { temperature, num_predict: maxTokens, num_ctx: 4096 },
        },
        timeoutMs,
      );
      const message = data?.message || {};
      return {
        content: String(message.content || '').trim(),
        toolCalls: (message.tool_calls || [])
          .map((call) => ({ name: call?.function?.name, arguments: parseArguments(call?.function?.arguments) }))
          .filter((call) => call.name),
      };
    },

    /** Reports whether Ollama is reachable and the configured model is pulled. */
    async status() {
      if (!enabled) return { available: false, modelInstalled: false, reason: 'disabled' };
      try {
        const response = await fetchImpl(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
        if (!response.ok) return { available: false, modelInstalled: false, reason: `status ${response.status}` };
        const data = await response.json();
        const names = (data?.models || []).flatMap((item) => [item.name, item.model]).filter(Boolean);
        const wanted = model.includes(':') ? model : `${model}:latest`;
        const modelInstalled = names.includes(model) || names.includes(wanted);
        return { available: modelInstalled, modelInstalled, reason: modelInstalled ? null : 'model not pulled' };
      } catch {
        return { available: false, modelInstalled: false, reason: 'unreachable' };
      }
    },

    /** Loads the model into memory ahead of the first question (fire and forget). */
    warmUp() {
      if (!enabled) return Promise.resolve(false);
      return post('/api/generate', { model, prompt: '', keep_alive: '30m' }, timeoutMs)
        .then(() => true)
        .catch(() => false);
    },
  };
}
