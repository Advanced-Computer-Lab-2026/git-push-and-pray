import { AppError } from '../../utils/AppError.js';
import { askJson } from '../llm/jsonLlm.js';

/**
 * "Do it for me" assistant: understands commands the browser's quick phrase rules did not
 * recognise, using the hosted LLM (services/llm/jsonLlm.js). The model only CHOOSES one of the
 * actions or pages the user's own screen offers and copies the details they stated; it never
 * executes anything. The browser asks for missing details and confirmation, then calls the
 * site's normal API as the user, so every permission check still applies.
 */
const MAX_ACTIONS = 80;
const MAX_PAGES = 80;
const ID = /^[a-z][a-z0-9_]{1,48}$/;
const INTERPRET_TIMEOUT_MS = 12000;
const CHOOSE_TIMEOUT_MS = 8000;

const SYSTEM_PROMPT = `You map one request from a university website user to ONE of the actions or pages they are allowed to use.
You get JSON: {"request": text, "actions": [{"id","description","example","params":[names]}], "pages": [{"to","label"}]}.
Reply with JSON only, in exactly one of these shapes:
{"actionId":"<an action id>","params":{"<param name>":"<value>"}}
{"actionId":"open_page","params":{"to":"<a page path>"}}
{"actionId":null,"params":{}}
{"actionId":null,"params":{},"candidates":["<action id>", ...],"question":"<one short clarifying question>"}
Rules:
- Choose an action when the user wants something done or answered; choose open_page only when they just want to see or go to a page.
- Use null when nothing fits or the request is not about the website.
- When one action fits the user's goal, choose it even if details are missing: the website asks for missing details itself.
- Only when two or more actions fit about equally well, do not guess: use the clarifying shape with those candidate action ids
  (2 or 3) and a short question to the user that names the choices in plain words (e.g. "Do you want to search students or open one student's details?").
  Refer to people by name or as "they"; never guess anyone's gender.
- Fill a param only with a value the user actually stated, copied as written (course codes like "CSEN 301", placeholders like STUDENT_1 or EMAIL_1, numbers, names, dates).
  For yes/no style choices use the user's own word (e.g. "approve", "reject", "wallet", "card").
- A param value is only the words for that detail (e.g. daysOff: "Sunday", range: "8:30 to 13:00"), never the whole request.
  Leave a param out when the request does not give it; the website will ask for it.
- Never invent values and never add params that are not listed for that action.`;

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Validates the action and page lists the browser sends (they describe what this user may do). */
export function validateCatalog({ actions, pages }) {
  if (!Array.isArray(actions) || actions.length > MAX_ACTIONS || !Array.isArray(pages) || pages.length > MAX_PAGES) {
    throw new AppError('actions and pages must be lists.', 400);
  }
  const cleanActions = actions
    .filter((action) => ID.test(action?.id || ''))
    .map((action) => ({
      id: action.id,
      description: cleanText(action.description, 200),
      ...(cleanText(action.example, 120) && { example: cleanText(action.example, 120) }),
      params: (Array.isArray(action.params) ? action.params : []).filter((p) => ID.test(p || '')).slice(0, 8),
    }));
  const cleanPages = pages
    .filter((page) => /^\/[a-z0-9/_-]*$/i.test(page?.to || ''))
    .map((page) => ({ to: page.to, label: cleanText(page.label, 60) }));
  return { actions: cleanActions, pages: cleanPages };
}

/** Replaces student IDs and email addresses with placeholders, so they never leave the server. */
export function redact(text) {
  const map = new Map();
  let counts = { STUDENT: 0, EMAIL: 0 };
  const swap = (kind) => (match) => {
    const existing = [...map.entries()].find(([, value]) => value === match);
    if (existing) return existing[0];
    counts = { ...counts, [kind]: counts[kind] + 1 };
    const key = `${kind}_${counts[kind]}`;
    map.set(key, match);
    return key;
  };
  const clean = text
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, swap('EMAIL'))
    .replace(/\b\d{2}-\d{4,5}\b/g, swap('STUDENT'));
  const restore = (value) => value.replace(/\b(?:STUDENT|EMAIL)_\d+\b/g, (key) => map.get(key) ?? key);
  return { clean, restore };
}

const none = (available, clarify = {}) => ({ available, actionId: null, params: {}, ...clarify });

/**
 * Returns { available, actionId, params } — actionId is null when nothing matched, and
 * available is false when the LLM could not be reached. Pages come back as actionId 'open_page'.
 */
export async function interpretCommand({ message, actions, pages, wait = true }) {
  const text = cleanText(message, 500);
  if (!text) throw new AppError('message is required.', 400);
  const catalog = validateCatalog({ actions, pages });
  const { clean, restore } = redact(text);

  let reply;
  const meta = {};
  try {
    reply = await askJson(
      SYSTEM_PROMPT,
      JSON.stringify({ request: clean, actions: catalog.actions, pages: catalog.pages }),
      (raw) => {
        if (!raw || typeof raw !== 'object' || !('actionId' in raw)) throw new Error('The LLM reply has no actionId.');
        return raw;
      },
      { attempts: wait ? 2 : 1, timeoutMs: INTERPRET_TIMEOUT_MS, noWait: !wait, meta, maxTokens: 300 },
    );
  } catch (error) {
    return error.code === 'LLM_BUSY' ? { ...none(false), busy: true, retryIn: error.retryIn } : none(false);
  }

  const rawParams = reply.params && typeof reply.params === 'object' ? reply.params : {};
  if (reply.actionId === 'open_page') {
    const page = catalog.pages.find((p) => p.to === rawParams.to);
    return page ? { available: true, model: meta.provider, actionId: 'open_page', params: { to: page.to } } : none(true, { model: meta.provider });
  }
  const action = catalog.actions.find((a) => a.id === reply.actionId);
  if (!action) {
    const candidates = (Array.isArray(reply.candidates) ? reply.candidates : [])
      .filter((id, i, all) => catalog.actions.some((a) => a.id === id) && all.indexOf(id) === i).slice(0, 3);
    const question = restore(cleanText(reply.question, 200));
    return none(true, { model: meta.provider, ...(candidates.length && { candidates, ...(question && { question }) }) });
  }
  const params = Object.fromEntries(
    action.params
      .map((p) => [p, restore(cleanText(String(rawParams[p] ?? ''), 200))])
      .filter(([, value]) => value),
  );
  return { available: true, model: meta.provider, actionId: action.id, params };
}

const CHOOSE_PROMPT = `A website assistant asked its user a question and offered numbered choices. Decide which choice the user's reply means.
You get JSON: {"question": text, "choices": [text, ...], "reply": text}.
Reply with JSON only: {"index": <the 1-based number of the choice>} or {"index": null} when the reply does not clearly pick exactly one choice.`;

/**
 * Maps a free-form answer ("the one on Monday", "the cheaper option") to one of the offered choices.
 * Returns { available, index } with a 0-based index or null. Never waits behind the free-tier limit.
 */
export async function chooseOption({ message, question, choices }) {
  const text = cleanText(message, 300);
  if (!text) throw new AppError('message is required.', 400);
  if (!Array.isArray(choices) || choices.length < 2 || choices.length > 12) throw new AppError('choices must be a list of 2 to 12 items.', 400);
  const list = choices.map((choice) => cleanText(String(choice), 120));
  const oneLine = (value) => value.replace(/\s+/g, ' ');
  const { clean } = redact([text, ...list, cleanText(question, 200)].map(oneLine).join('\n'));
  const [reply, ...rest] = clean.split('\n');
  const asked = rest.pop();
  const meta = {};
  try {
    const answer = await askJson(
      CHOOSE_PROMPT,
      JSON.stringify({ question: asked, choices: rest, reply }),
      (raw) => {
        if (!raw || typeof raw !== 'object' || !('index' in raw)) throw new Error('The LLM reply has no index.');
        return raw;
      },
      { attempts: 1, timeoutMs: CHOOSE_TIMEOUT_MS, noWait: true, meta, maxTokens: 40 },
    );
    const index = Number(answer.index);
    return { available: true, model: meta.provider, index: Number.isInteger(index) && index >= 1 && index <= list.length ? index - 1 : null };
  } catch (error) {
    return { available: false, index: null, ...(error.code === 'LLM_BUSY' && { busy: true, retryIn: error.retryIn }) };
  }
}
