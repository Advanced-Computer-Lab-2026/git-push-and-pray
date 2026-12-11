import { AppError } from '../../utils/AppError.js';
import { getLlmClient } from './chatService.js';

/**
 * "Do it for me" assistant: language-model fallback for commands the browser's built-in rules
 * did not recognise. The model only CHOOSES one of the actions the user's own screen offers; it
 * never executes anything. The browser asks for missing details and confirmation, then calls the
 * site's normal API as the user, so every permission check still applies.
 */
const MAX_ACTIONS = 80;
const MAX_PAGES = 80;
const ID = /^[a-z][a-z0-9_]{1,48}$/;

const SYSTEM_PROMPT = [
  'You turn a website user\'s request into ONE tool call.',
  'Pick the tool that matches what the user wants to do. Use open_page when they only want to see or go to a page.',
  'Fill only the parameters the user actually stated; leave the others out. Never invent values.',
  'If nothing fits, reply with the single word NONE and call no tool.',
].join('\n');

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
      params: (Array.isArray(action.params) ? action.params : []).filter((p) => ID.test(p || '')).slice(0, 6),
    }));
  const cleanPages = pages
    .filter((page) => /^\/[a-z0-9/_-]*$/i.test(page?.to || ''))
    .map((page) => ({ to: page.to, label: cleanText(page.label, 60) }));
  return { actions: cleanActions, pages: cleanPages };
}

function toolDefinitions({ actions, pages }) {
  const tools = actions.map((action) => ({
    type: 'function',
    function: {
      name: action.id,
      description: action.description,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(action.params.map((p) => [p, { type: 'string' }])),
      },
    },
  }));
  if (pages.length) {
    tools.push({
      type: 'function',
      function: {
        name: 'open_page',
        description: `Open a page of the website. Pages: ${pages.map((p) => `${p.label} (${p.to})`).join('; ')}`,
        parameters: { type: 'object', properties: { to: { type: 'string', enum: pages.map((p) => p.to) } }, required: ['to'] },
      },
    });
  }
  return tools;
}

/**
 * Returns { available, actionId, params } — actionId is null when the model is offline or
 * nothing matched. 'open_page' is returned as actionId 'open_page' with params.to.
 */
export async function interpretCommand({ message, actions, pages }) {
  const text = cleanText(message, 500);
  if (!text) throw new AppError('message is required.', 400);
  const catalog = validateCatalog({ actions, pages });
  const llm = getLlmClient();

  const status = await llm.status();
  if (!status.available) return { available: false, actionId: null, params: {} };

  try {
    const reply = await llm.chat({
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: text }],
      tools: toolDefinitions(catalog),
      temperature: 0,
      maxTokens: 200,
    });
    const call = reply.toolCalls[0];
    if (!call) return { available: true, actionId: null, params: {} };

    if (call.name === 'open_page') {
      const page = catalog.pages.find((p) => p.to === call.arguments?.to);
      return page ? { available: true, actionId: 'open_page', params: { to: page.to } } : { available: true, actionId: null, params: {} };
    }
    const action = catalog.actions.find((a) => a.id === call.name);
    if (!action) return { available: true, actionId: null, params: {} };
    const params = Object.fromEntries(
      action.params
        .map((p) => [p, cleanText(String(call.arguments?.[p] ?? ''), 200)])
        .filter(([, value]) => value),
    );
    return { available: true, actionId: action.id, params };
  } catch {
    return { available: false, actionId: null, params: {} };
  }
}
