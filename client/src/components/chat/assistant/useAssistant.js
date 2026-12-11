import { useCallback, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../../services/apiClient';
import { catalogFor } from './actionCatalog';
import { isNo, isYes, matchAction, matchPage, normalize, pickOption } from './commandParser';

const HELP = /^(help|what can you do|what can i (ask|say)|what do you do|commands|list commands)\b/;
const errorText = (error) => error?.response?.data?.message || error?.message || 'Something went wrong.';

/** Language-model fallback on the server: picks one of this user's actions or pages, or nothing. */
async function interpretOnServer(message, { actions, pages }) {
  try {
    const { data } = await apiClient.post('/assistant/interpret', {
      message,
      actions: actions.map((a) => ({ id: a.id, description: a.description, params: a.params.map((p) => p.name) })),
      pages: pages.map((p) => ({ to: p.to, label: p.label })),
    });
    return data.data;
  } catch {
    return { available: false, actionId: null, params: {} };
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
  const pending = useRef(null); // { action, raw, params, labels, stage: 'collect'|'confirm', param, options, prepared }
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const say = useCallback((content, extra = {}) => {
    setMessages((list) => [...list, { role: 'assistant', content, ...extra }]);
    return content;
  }, []);

  const execute = useCallback(async (state) => {
    pending.current = null;
    try {
      const result = await state.action.run(state.params, ctxRef.current);
      const reply = say(result.reply, { done: true });
      if (result.navigate) ctxRef.current.navigate(result.navigate);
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
        const firstAsk = !res.options && (state.raw[param.name] ?? null) === null && param.ask;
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
    for (const param of action.params) raw[param.name] = preset[param.name] ?? param.extract(text);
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
      pending.current = null; // a new command replaces the unconfirmed one
    } else if (state?.stage === 'collect') {
      if (isNo(text)) {
        pending.current = null;
        return say('Okay, cancelled.');
      }
      const { param, options } = state;
      if (options) {
        const picked = pickOption(text, options);
        if (!picked) return say('Sorry, I did not catch which one. Say its number, or "cancel".', { options: options.map((o, i) => `${i + 1}. ${o.label}`), waiting: true });
        state.params[param.name] = picked.value;
        state.labels[param.name] = picked.label;
      } else {
        state.raw[param.name] = param.extract(text) ?? (param.free ? text : null);
      }
      return advance(state);
    }

    if (HELP.test(normalize(text))) {
      const list = catalog.actions.map((a) => `• ${a.description}. Say "${a.examples[0]}"`).join('\n');
      return say(`I can do these for you:\n${list}\n\nI can also open any of your pages, for example "Open ${catalog.pages[1]?.label || 'my profile'}". I always ask before changing anything.`);
    }

    const action = matchAction(text, catalog.actions);
    if (action) return start(action, text);
    const page = matchPage(text, catalog.pages);
    if (page) {
      ctxRef.current.navigate(page.to);
      return say(`Opening ${page.label}.`, { done: true });
    }

    const guess = await interpretOnServer(text, catalog);
    if (guess.actionId === 'open_page') {
      const target = catalog.pages.find((p) => p.to === guess.params.to);
      if (target) {
        ctxRef.current.navigate(target.to);
        return say(`Opening ${target.label}.`, { done: true });
      }
    }
    const chosen = catalog.actions.find((a) => a.id === guess.actionId);
    if (chosen) return start(chosen, text, guess.params);

    // Pages can also be named without a verb ("slot changes").
    const loosePage = matchPage(text, catalog.pages, { requireVerb: false });
    if (loosePage) {
      ctxRef.current.navigate(loosePage.to);
      return say(`Opening ${loosePage.label}.`, { done: true });
    }
    return say(`Sorry, I did not understand that. Say "what can you do?" to hear everything I can do, or try ${catalog.actions.slice(-2).flatMap((a) => a.examples).map((e) => `"${e}"`).join(' or ')}.`);
  }, [advance, catalog, execute, say, start]);

  /** Sends a typed or spoken command and resolves to the assistant's reply text. */
  const send = useCallback(async (text) => {
    const message = String(text || '').trim();
    if (!message || busy) return null;
    setMessages((list) => [...list, { role: 'user', content: message }]);
    setBusy(true);
    try {
      return await handle(message);
    } catch (error) {
      pending.current = null;
      return say(`I could not finish that: ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
  }, [busy, handle, say]);

  const cancel = useCallback(() => {
    pending.current = null;
    setMessages([]);
  }, []);

  const examples = useMemo(
    () => [...catalog.actions.flatMap((a) => a.examples).slice(0, 4), `Open ${catalog.pages[1]?.label || 'my profile'}`],
    [catalog],
  );

  return { messages, busy, send, cancel, examples, isWaiting: () => Boolean(pending.current) };
}
