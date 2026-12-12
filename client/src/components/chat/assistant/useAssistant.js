import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../../services/apiClient';
import { pageCommand } from './pageCommands';
import { directoryIntent } from './actions/directory';
import { catalogFor } from './actionCatalog';
import { categoryForAction, PAGE_CATEGORY } from './commandCategories';
import { isNo, isYes, matchAction, matchPage, normalize, pickOption } from './commandParser';

const PAGE_COMMAND_TOOL = {
  id: 'operate_page',
  description: 'Use a visible control on the current page. Return command as "press LABEL", "fill LABEL with VALUE", "select VALUE in LABEL", "check LABEL", "uncheck LABEL" or "list page controls". Use labels and values given by the user.',
  params: ['command'],
};

const HELP = /^(help|what can you do|what can i (ask|say)|what do you do|commands|list commands)\b/;
const STOP_WORDS = new Set(['i', 'me', 'my', 'a', 'an', 'the', 'to', 'for', 'of', 'and', 'or', 'please', 'can', 'you', 'want', 'would', 'like', 'it', 'this', 'that', 'is', 'on', 'in', 'with', 'do', 'some', 'thing', 'stuff']);
const INTERPRET_TIMEOUT_MS = 30000;
const CHOOSE_TIMEOUT_MS = 10000;

/** The few actions whose wording overlaps the request most, used to ask "did you mean…?". */
export function closestActions(text, actions, limit = 3) {
  const words = normalize(text).split(' ').filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  if (!words.length) return [];
  return actions
    .map((action, index) => {
      const haystack = normalize([action.description, ...(action.examples || []), ...(action.match || []).flat()].join(' '));
      const score = words.filter((w) => haystack.includes(w.replace(/s$/, ''))).length;
      return { action, score, index };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.action);
}

const errorText = (error) => error?.response?.data?.message || error?.message || 'Something went wrong.';

/**
 * The AI model on the server: picks one of this user's actions or pages, or nothing.
 * wait: false returns { busy, retryIn } at once when the free tier cannot answer right now.
 */
async function interpretOnServer(message, { actions, pages }, { wait = false } = {}) {
  try {
    const { data } = await apiClient.post('/assistant/interpret', {
      message,
      wait,
      actions: [...actions.map((a) => ({ id: a.id, description: a.description, example: a.examples?.[0], params: a.params.map((p) => p.name) })), PAGE_COMMAND_TOOL],
      pages: pages.map((p) => ({ to: p.to, label: p.label })),
    }, { timeout: INTERPRET_TIMEOUT_MS });
    return data.data || { available: false, actionId: null, params: {} };
  } catch {
    return { available: false, actionId: null, params: {} };
  }
}

// Choices that name a student are never sent to the AI model.
const PERSONAL = /\b\d{2}-\d{4,5}\b|@/;

/** Asks the AI model which offered choice a free-form answer means; null when unsure or unavailable. */
async function chooseOnServer(message, question, options) {
  const labels = options.map((o) => String(o.label));
  if (labels.length < 2 || labels.length > 12 || labels.some((label) => PERSONAL.test(label))) return null;
  try {
    const { data } = await apiClient.post('/assistant/choose', { message, question, choices: labels }, { timeout: CHOOSE_TIMEOUT_MS });
    const index = data?.data?.index;
    return Number.isInteger(index) ? { ...options[index], model: data.data.model } : null;
  } catch {
    return null;
  }
}

/**
 * "Do it for me" conversation engine.
 * ctx: { role, userId, navigate, logout, markAllNotificationsRead }
 * Returns { messages, busy, send, cancel, examples, isWaiting }.
 */
export function useAssistant(ctx) {
  const catalog = useMemo(() => catalogFor(ctx.role), [ctx.role]);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const needsRephrase = useRef(false);
  const inFlight = useRef(false);
  const lastRiskStudent = useRef(null);
  const pending = useRef(null); // { action, raw, params, labels, stage: 'collect'|'confirm', param, options, prepared }
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const aiTurn = useRef(false); // true (hosted) or 'local' while answering a command an AI model understood

  const say = useCallback((content, extra = {}) => {
    const message = { role: 'assistant', content, ...(aiTurn.current && { ai: aiTurn.current }), ...extra }; // read the flag now, not at render
    setMessages((list) => [...list, message]);
    return extra.options?.length && extra.options.length <= 6 ? `${content} ${extra.options.join('. ')}.` : content;
  }, []);

  const execute = useCallback(async (state) => {
    pending.current = null;
    if (!mounted.current) return null;
    try {
      const result = await state.action.run(state.params, { ...ctxRef.current, lastRiskStudent: lastRiskStudent.current }, state.labels);
      if (state.action.id === 'query_risk_radar') lastRiskStudent.current = result.studentId || null;
      const reply = say(result.reply, {
        done: true,
        ...(result.model && { ai: result.model === 'local' ? 'local' : true }),
        ...(result.suggestions?.length && { suggestions: result.suggestions }),
      });
      if (mounted.current && result.navigate) ctxRef.current.navigate(result.navigate);
      return reply;
    } catch (error) {
      return say(`I could not finish that: ${errorText(error)}`);
    }
  }, [say]);

  /** Fills the next missing detail, then prepares, confirms and runs the action. */
  const advance = useCallback(async (state) => {
    for (const param of state.action.params) {
      if (state.params[param.name] !== undefined) continue;
      if (param.when && !param.when(state.params)) continue;
      const res = await param.resolve(state.raw[param.name] ?? null, ctxRef.current, state.params);
      if (res.error) {
        pending.current = null;
        return say(res.error);
      }
      if (res.ask) {
        // First time a detail is missing, ask the full question; when an answer was unusable, re-ask briefly.
        const firstAsk = !res.options && !res.final && (state.raw[param.name] ?? null) === null && param.ask;
        pending.current = { ...state, stage: 'collect', param, options: res.options || null };
        return say(firstAsk || res.ask, { options: res.options?.map((o, i) => `${i + 1}. ${o.label}`), waiting: true });
      }
      state.params[param.name] = res.value;
      state.labels[param.name] = res.label;
    }

    if (state.action.prepare && !state.prepared) {
      state.prepared = true;
      const prep = await state.action.prepare(state.params, ctxRef.current);
      if (prep.stop) {
        pending.current = null;
        return say(prep.stop);
      }
    }

    const question = state.action.confirm?.(state.params, state.labels);
    if (question) {
      pending.current = { ...state, stage: 'confirm' };
      return say(question, { confirm: true, waiting: true });
    }
    return execute(state);
  }, [execute, say]);

  const start = useCallback((action, text, preset = {}) => {
    const raw = {};
    for (const param of action.params) {
      const given = preset[param.name];
      // An AI-supplied value is still parsed by the param's own extractor; if that fails, the user's text is
      // tried. Unparsed text is kept only when the user actually said it, so a model cannot invent details.
      const said = given !== undefined && given !== null && normalize(text).includes(normalize(String(given))) && normalize(String(given)) !== '';
      raw[param.name] = given !== undefined && given !== null && given !== ''
        ? (param.extract(String(given)) ?? param.extract(text) ?? (said ? String(given) : null))
        : param.extract(text);
    }
    return advance({ action, raw, params: {}, labels: {}, prepared: false });
  }, [advance]);

  const handle = useCallback(async (text) => {
    const state = pending.current;
    if (state?.stage === 'confirm') {
      if (isYes(text)) return execute(state);
      if (isNo(text)) {
        pending.current = null;
        return say('Okay, I cancelled that. Nothing was changed.');
      }
      if (/^(yes|sure|okay|ok|confirm)\b/.test(normalize(text))) return say('Please confirm the action as stated, or cancel to change it.', { confirm: true, waiting: true });
      if (!matchAction(text, catalog.actions) && !matchPage(text, catalog.pages) && !HELP.test(normalize(text))) {
        return say('Should I go ahead with the change above? Say yes or cancel.', { confirm: true, waiting: true });
      }
      pending.current = null; // a new command replaces the unconfirmed one
    } else if (state?.stage === 'clarify') {
      pending.current = null;
      if (state.options.length === 1 && isYes(text)) return start(state.options[0].value, state.text, state.preset);
      if (state.options.length === 1 && isNo(text)) {
        needsRephrase.current = true;
        return say('Okay. Could you say it another way?');
      }
      if (isNo(text)) return say('Okay, cancelled.');
      const picked = pickOption(text, state.options) || await chooseOnServer(text, 'Which task did you mean?', state.options);
      if (picked) return start(picked.value, state.text);
      // Anything else is treated as a new, rephrased request.
    } else if (state?.stage === 'collect') {
      if (isNo(text) && !(state.param.keepOnNo && !/^(cancel|abort)\b/.test(normalize(text)))) {
        pending.current = null;
        return say('Okay, cancelled.');
      }
      const { param, options } = state;
      if (options) {
        let picked = pickOption(text, options);
        if (!picked) {
          picked = await chooseOnServer(text, param.ask || 'Which one?', options);
          if (picked) aiTurn.current = picked.model === 'local' ? 'local' : true;
        }
        if (!picked) return say('Sorry, I did not catch which one. Say its number, or "cancel".', { options: options.map((o, i) => `${i + 1}. ${o.label}`), waiting: true });
        if (param.repeat) {
          state.raw[param.name] = [...(state.raw[param.name] || []), picked.value];
        } else {
          state.params[param.name] = picked.value;
          state.labels[param.name] = picked.label;
        }
      } else {
        state.raw[param.name] = param.extract(text) ?? (param.free ? text : null);
      }
      return advance(state);
    }

    if (HELP.test(normalize(text))) {
      const actions = catalog.actions.map((item) => ({ example: item.examples[0], description: item.description, category: categoryForAction(item.id) }));
      const pages = catalog.pages.map((page) => ({ example: `Open ${page.label}`, description: `Open ${page.label}`, category: PAGE_CATEGORY }));
      const commands = [...actions, ...pages].filter((item, index, list) => list.findIndex((entry) => entry.example === item.example) === index);
      return say(`Choose a task or page for your account, or type it in your own words. On an open page, say "list page controls", "press Save", "fill Course name with Calculus", "select Spring in Term", or "check Notify me". I always ask before changing anything.`, { commands });
    }

    // Commands for the controls on the open page stay exact and local.
    const command = pageCommand(text);
    if (command?.reply) return say(command.reply);
    if (command?.action) return start(command.action, text);

    const role = ctxRef.current.role;
    const openPage = (page) => {
      ctxRef.current.navigate(page.to);
      return say(`Opening ${page.label}.`, { done: true });
    };
    const thinking = (content) => setMessages((list) => [...list.filter((m) => !m.thinking), { role: 'assistant', content, thinking: true }]);
    const doneThinking = () => setMessages((list) => list.filter((m) => !m.thinking));

    /** Acts on the model's choice; undefined when it chose nothing. */
    const follow = (guess) => {
      if (!guess.available || !guess.actionId) return undefined;
      aiTurn.current = guess.model === 'local' ? 'local' : true;
      if (guess.actionId === 'open_page') {
        const target = catalog.pages.find((p) => p.to === guess.params?.to);
        if (!target) return undefined;
        const directPage = matchPage(text, catalog.pages);
        if (directPage && directPage.to !== target.to) {
          aiTurn.current = false;
          return openPage(directPage);
        }
        return openPage(target);
      }
      if (guess.actionId === PAGE_COMMAND_TOOL.id) {
        const interpreted = pageCommand(String(guess.params?.command || ''));
        if (interpreted?.action) return start(interpreted.action, text);
        needsRephrase.current = true;
        return say(interpreted?.reply || 'Which control should I use? Say its name or ask me to list page controls.');
      }
      const chosen = catalog.actions.find((a) => a.id === guess.actionId);
      const directAction = matchAction(text, catalog.actions);
      if (chosen && directAction && directAction.id !== chosen.id) {
        const options = [directAction, chosen].map((action) => ({ value: action, label: action.description }));
        pending.current = { stage: 'clarify', text, options };
        return say('The AI and local command matches point to different tasks. Which one do you mean?', {
          options: options.map((option, index) => `${index + 1}. ${option.label}`),
          waiting: true,
          clarify: true,
        });
      }
      if (chosen && guess.model === 'local' && !directAction) {
        pending.current = { stage: 'clarify', text, preset: guess.params, options: [{ value: chosen, label: chosen.description }] };
        return say(`I think you want to: ${chosen.description.charAt(0).toLowerCase()}${chosen.description.slice(1)}. Is that right?`, { confirm: true, waiting: true });
      }
      if (chosen) return start(chosen, text, chosen.id === 'read_capacity_analytics' ? {} : guess.params);
      aiTurn.current = false;
      return undefined;
    };

    /** The built-in phrase rules for known actions, pages and directory requests. */
    const byRules = async () => {
      const direct = await directoryIntent(text, role);
      const directAction = direct && catalog.actions.find((item) => item.id === direct.id);
      if (directAction) return () => start(directAction, direct.text);
      const action = matchAction(text, catalog.actions);
      if (action) return () => start(action, text);
      const page = matchPage(text, catalog.pages)
        || catalog.pages.find((entry) => [entry.label, ...entry.keywords].some((name) => normalize(name) === normalize(text)));
      if (page) return () => openPage(page);
      const followup = await directoryIntent(text, role, { late: true });
      const directoryAction = followup && catalog.actions.find((item) => item.id === followup.id);
      if (directoryAction) return () => start(directoryAction, followup.text);
      return null;
    };

    /** Nothing fitted for sure: ask which task was meant, or ask for a rephrase. */
    const clarify = (guess) => {
      const fromModel = (guess.candidates || []).map((id) => catalog.actions.find((a) => a.id === id)).filter(Boolean);
      const candidates = fromModel.length ? fromModel : closestActions(text, catalog.actions);
      if (candidates.length) {
        aiTurn.current = fromModel.length > 0 && (guess.model === 'local' ? 'local' : true);
        const options = candidates.map((a) => ({ value: a, label: a.description }));
        pending.current = { stage: 'clarify', text, options };
        const question = (fromModel.length && guess.question) || `I am not sure what you mean${guess.available ? '' : ' (the AI model could not be reached)'}. Did you mean one of these? Say its number, or rephrase.`;
        return say(question, { options: options.map((o, i) => `${i + 1}. ${o.label}`), waiting: true, clarify: true });
      }
      needsRephrase.current = true;
      if (!guess.available) return say(`I could not reach the AI model just now, and I did not recognise that wording myself. Could you rephrase the task, or say "what can you do?" to choose a command?`);
      return say(`Sorry, I did not understand that. Could you rephrase the task? You can also try ${catalog.actions.slice(-2).flatMap((a) => a.examples).map((e) => `"${e}"`).join(' or ')}.`);
    };

    // Let the answer call use the model with analytics context, rather than spending the
    // hosted provider's request window on a separate action-selection call first.
    const directAnalyticsAction = catalog.actions.find((action) => action.id === 'read_capacity_analytics');
    const path = window.location.pathname;
    const studentFollowup = lastRiskStudent.current && /\b(their|they|them|his|her|this student|that student)\b/i.test(text);
    const readRequest = /^(?:who|what|when|where|why|how|which|is|are|does|do we|can you (?:explain|find|show)|show|find|filter|compare|list|rank|tell|summari[sz]e|explain|give|count|only|look(?:\s+(?:for|up))?|search|details?|clear|reset)\b/i.test(text) || /\?$/.test(text);
    const radar = catalog.actions.find(action => action.id === 'query_risk_radar');
    if (radar && readRequest && (path === '/risk-radar' || matchAction(text, [radar]) ||
      (path === '/analytics' && (studentFollowup || /\b(?:\d{2,4}-\d{3,8}|student (?:named|called)|risk (?:score|level)|gpa|probation)\b/i.test(text))))) return start(radar, text);
    if (directAnalyticsAction && readRequest && path === '/analytics') return start(directAnalyticsAction, text);
    if (directAnalyticsAction && matchAction(text, [directAnalyticsAction])) {
      return start(directAnalyticsAction, text);
    }

    const directDirectoryIntent = await directoryIntent(text, role);
    const directDirectoryAction = directDirectoryIntent && catalog.actions.find((item) => item.id === directDirectoryIntent.id);
    if (directDirectoryAction) return start(directDirectoryAction, directDirectoryIntent.text);

    const directPage = matchPage(text, catalog.pages);
    if (directPage) return openPage(directPage);

    // Let the configured LLM provider interpret each other supported request first.
    thinking('Working it out with the AI model…');
    const guess = await interpretOnServer(text, catalog, { wait: false });
    if (!mounted.current) return null;
    doneThinking();
    const followed = follow(guess);
    if (followed !== undefined) return followed;

    // Rule-based actions and pages keep every supported task usable when the LLM is down or unsure.
    const rule = await byRules();
    if (rule) return rule();

    return clarify(guess);
  }, [advance, catalog, execute, say, start]);

  /** Sends a typed or spoken command and resolves to the assistant's reply text. */
  const send = useCallback(async (text) => {
    const message = String(text || '').trim();
    if (!message || inFlight.current) return null;
    if (/\b(?:\d[ -]?){13,19}\b/.test(message) || /\b(?:password|passcode|one.time code|card number|cardholder|security code|cvv|cvc|card expiry)\b/i.test(message)) {
      return say('Enter private account or card details directly in the website form.');
    }
    needsRephrase.current = false;
    inFlight.current = true;
    if (!pending.current) aiTurn.current = false;
    setMessages((list) => [...list, { role: 'user', content: message }]);
    setBusy(true);
    try {
      return await handle(message);
    } catch (error) {
      pending.current = null;
      return say(`I could not finish that: ${errorText(error)}`);
    } finally {
      // A multi-step task the model started keeps its marker until it ends.
      if (!pending.current) aiTurn.current = false;
      inFlight.current = false;
      setBusy(false);
    }
  }, [handle, say]);

  const cancel = useCallback(() => {
    lastRiskStudent.current = null;
    pending.current = null;
    setMessages([]);
  }, []);

  const pathname = window.location.pathname;
  const examples = useMemo(
    () => {
      const contextual = { '/analytics': 'read_capacity_analytics', '/risk-radar': 'query_risk_radar' }[pathname];
      const insight = catalog.actions.find(action => action.id === contextual);
      if (insight) return insight.examples;
      const actions = catalog.actions.filter((action) => action.roles.length < 5);
      return [...actions.slice(0, 1), ...actions.filter((action) => action.id.includes('tutor')).slice(0, 1)]
        .map((action) => action.examples[0]).concat('What can you do?');
    },
    [catalog, pathname],
  );

  return { messages, busy, send, cancel, examples, isWaiting: () => Boolean(pending.current || needsRephrase.current) };
}
