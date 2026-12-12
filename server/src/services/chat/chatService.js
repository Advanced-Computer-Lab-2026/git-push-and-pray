import mongoose from 'mongoose';
import ChatSession, { CHAT_HISTORY_LIMIT, CHAT_SESSION_TTL_MS } from '../../models/ChatSession.js';
import { AppError } from '../../utils/AppError.js';
import { mergeConstraints } from './gpaPlanner.js';
import { parseBareTarget, parseMessage } from './intentParser.js';
import { createOllamaClient } from './llmClient.js';
import {
  HELP_TEXT,
  OTHER_STUDENT_REFUSAL,
  acceptReply,
  composeDraft,
} from './replyTemplates.js';
import { OLLAMA_TOOL_DEFINITIONS, createToolContext, runTool } from './tools.js';

/**
 * Feature 2: "Ask the Advisor" chatbot.
 *
 * The model talks, the backend calculates:
 * 1. Fixed rules refuse questions about other students.
 * 2. The intent parser picks the tools for common questions; otherwise the model picks them.
 * 3. Tools run on the server for the logged-in student only.
 * 4. The model rewrites a draft built from the tool results. If it adds a number or course
 *    code that is not in the draft, or the model is offline, the draft itself is sent.
 */

export const MAX_MESSAGE_LENGTH = 1000;
const MAX_TOOL_CALLS = 3;
const MODEL_HISTORY = 6;

export const SYSTEM_PROMPT = [
  'You are "Ask the Advisor", the academic advising assistant of the German University in Cairo (GUC).',
  'You talk to one advising student about their own academic situation only.',
  'Rules:',
  '- Answer only from the tool results and facts you are given. If something is not in them, say you do not have that information.',
  '- Never calculate grades or GPAs yourself; the plan_gpa tool does all arithmetic.',
  '- Use the degree-roadmap tool for roadmap, prerequisite, remaining-course and graduation-path questions.',
  '- The GUC uses the German grade scale: 0.7 is the best grade, 4.0 the lowest pass, 5.0 a fail. A lower GPA is better.',
  '- You are read-only: you cannot change schedules, requests or payments. Point the student to the right page instead.',
  "- Never discuss other students' data, and never mention risk scores.",
  '- Politely decline topics unrelated to the student’s studies at the GUC.',
  '- GPA projections are estimates, not guarantees.',
  '- Keep answers short, friendly and in plain English. No tables.',
].join('\n');

let llm = createOllamaClient();

/** Tests replace the language model with a fake. */
export function setLlmClient(client) {
  llm = client;
}

export function getLlmClient() {
  return llm;
}

const NUMBER = /\d+(?:\.\d+)?/g;
const CODE = /\b[A-Z]{2,5}\s?\d{3,4}\b/g;
const normaliseNumber = (value) => String(Number(value));

/**
 * True when every number and course code in `reply` also appears in `source`.
 * Keeps the model from inventing grades, GPAs or courses.
 */
export function isGrounded(reply, source) {
  const allowedNumbers = new Set((String(source).match(NUMBER) || []).map(normaliseNumber));
  const allowedCodes = new Set((String(source).match(CODE) || []).map((c) => c.replace(/\s/g, '')));
  const numbers = (String(reply).match(NUMBER) || []).map(normaliseNumber);
  const codes = (String(reply).match(CODE) || []).map((c) => c.replace(/\s/g, ''));
  return numbers.every((n) => allowedNumbers.has(n)) && codes.every((c) => allowedCodes.has(c));
}

function validateMessage(message) {
  if (typeof message !== 'string' || !message.trim()) throw new AppError('Message is required.', 400);
  const text = message.trim();
  if (text.length > MAX_MESSAGE_LENGTH) {
    throw new AppError(`Message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).`, 400);
  }
  return text;
}

async function loadSession(userId, sessionId) {
  if (sessionId && mongoose.isValidObjectId(sessionId)) {
    const existing = await ChatSession.findOne({ _id: sessionId, user: userId });
    if (existing) return existing;
  }
  return new ChatSession({ user: userId, messages: [] });
}

/**
 * plan_gpa arguments taken only from what the student wrote. When the advisor is waiting
 * for a target, the horizon and caps given earlier are carried over and a bare "1.3"
 * counts as the target.
 */
function planArgs(parsed, session) {
  const pending = session.plannerState?.pendingPlan;
  const args = {
    targetGpa: parsed.targetGpa ?? (pending ? parseBareTarget(parsed.text) : null),
    numTerms: parsed.numTerms ?? undefined,
    byGraduation: parsed.byGraduation,
    constraints: parsed.constraints,
  };
  if (pending) {
    if (args.numTerms === undefined && !args.byGraduation) {
      args.numTerms = pending.numTerms ?? undefined;
      args.byGraduation = Boolean(pending.byGraduation);
    }
    args.constraints = mergeConstraints(pending.constraints || [], args.constraints);
  }
  return args;
}

/** Chooses tools from the parsed message. Returns [{ name, args }] or a direct reply. */
function toolsForIntent(parsed, session) {
  const { intents, courses } = parsed;
  if (intents.includes('reset')) return { direct: 'reset' };

  const calls = [];
  const course = courses[0];
  if (intents.includes('unlocks') && course) calls.push({ name: 'get_course_unlocks', args: { courseCode: course.code } });
  if (intents.includes('eligibility') && course) calls.push({ name: 'check_course_eligibility', args: { courseCode: course.code } });
  if (intents.includes('roadmap')) calls.push({ name: 'get_my_degree_roadmap', args: {} });

  // A reply to "What GPA would you like to reach?" such as "by graduation" or "1.3".
  const answersPendingQuestion =
    session.plannerState?.pendingPlan &&
    intents.every((intent) => intent === 'plan_gpa') &&
    (parsed.byGraduation || parsed.numTerms !== null || parsed.targetGpa !== null || parseBareTarget(parsed.text) !== null);
  if (intents.includes('plan_gpa') || answersPendingQuestion) {
    calls.push({ name: 'plan_gpa', args: planArgs(parsed, session) });
  }
  if (intents.includes('profile') && !intents.includes('roadmap')) calls.push({ name: 'get_my_profile', args: {} });
  if (intents.includes('history') && !intents.includes('roadmap')) calls.push({ name: 'get_my_academic_history', args: {} });
  if (intents.includes('schedule_status')) calls.push({ name: 'get_my_schedule_status', args: {} });

  if (calls.length === 0 && intents.includes('accept')) return { direct: 'accept' };
  if (calls.length === 0 && session.plannerState?.targetGpa && /\b(plan|again|redo|recalculate)\b/i.test(parsed.text)) {
    calls.push({ name: 'plan_gpa', args: {} });
  }
  return { calls };
}

function historyForModel(session) {
  return session.messages.slice(-MODEL_HISTORY).map((m) => ({ role: m.role, content: m.content }));
}

/**
 * Lets the model choose tools for messages the parser did not recognise. The model may
 * pick plan_gpa, but its target, horizon and caps always come from the student's own words.
 */
async function modelChoosesTools(ctx, session, parsed) {
  const { text } = parsed;
  const response = await llm.chat({
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...historyForModel(session), { role: 'user', content: text }],
    tools: OLLAMA_TOOL_DEFINITIONS,
  });
  if (!response.toolCalls.length) return { results: [], directReply: response.content };

  const results = [];
  for (const call of response.toolCalls.slice(0, MAX_TOOL_CALLS)) {
    const args = call.name === 'plan_gpa' ? planArgs(parsed, session) : call.arguments;
    results.push(await runTool(ctx, call.name, args));
  }
  return { results, directReply: null };
}

/** Asks the model to reword the draft; falls back to the draft when it is offline or invents facts. */
async function reword(text, draft) {
  const response = await llm.chat({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content:
          `The student asked: "${text}"\n\nDraft answer built from the university system:\n${draft}\n\n` +
          'Rewrite the draft as a short, friendly reply to the student (at most 120 words). ' +
          'Keep every number, grade and course code exactly as written. Do not add any fact, number or course that is not in the draft. ' +
          'Keep the sentence saying it is an estimate if there is one.',
      },
    ],
    temperature: 0.3,
  });
  const reply = response.content;
  if (!reply || !isGrounded(reply, draft)) return { reply: draft, mode: 'fallback' };
  return { reply, mode: 'llm' };
}

function linksFor(results) {
  const links = [];
  for (const { name, result } of results) {
    if (!result?.link) continue;
    if (name === 'get_course_unlocks' || name === 'check_course_eligibility') {
      links.push({ label: `View ${result.courseCode} on my roadmap`, to: result.link });
    } else if (name === 'get_my_degree_roadmap') {
      links.push({ label: 'Open your degree roadmap', to: result.link });
    } else if (name === 'get_my_schedule_status') {
      links.push({ label: 'Open advising', to: result.link });
    }
  }
  return links;
}

function planFor(results) {
  const plan = [...results].reverse().find((r) => r.name === 'plan_gpa' && r.result?.rows)?.result;
  if (!plan) return null;
  return {
    status: plan.status,
    targetGpa: plan.targetGpa,
    currentGpa: plan.currentGpa,
    projectedGpa: plan.projectedGpa,
    termsUsed: plan.termsUsed,
    minTermsNeeded: plan.minTermsNeeded,
    slack: plan.slack,
    rows: plan.rows,
    assumptions: plan.assumptions,
    warnings: plan.warnings,
  };
}

async function saveTurn(session, userText, reply) {
  session.messages.push({ role: 'user', content: userText.slice(0, 4000) }, { role: 'assistant', content: reply.slice(0, 4000) });
  if (session.messages.length > CHAT_HISTORY_LIMIT) {
    session.messages = session.messages.slice(-CHAT_HISTORY_LIMIT);
  }
  session.expiresAt = new Date(Date.now() + CHAT_SESSION_TTL_MS);
  session.markModified('plannerState');
  await session.save();
}

/**
 * Handles one chat message from an advising student.
 * @returns {{ sessionId, reply, mode: 'llm'|'fallback'|'rules'|'guardrail', plan, links }}
 */
export async function handleChatMessage({ userId, message, sessionId = null }) {
  const text = validateMessage(message);
  const session = await loadSession(userId, sessionId);
  const ctx = createToolContext({ userId, session });

  const [progress, catalog] = await Promise.all([ctx.progress(), ctx.catalog()]);
  const parsed = {
    ...parseMessage(text, {
      catalog,
      currentCourses: progress.inProgressCourses.map((c) => ({ code: c.code, name: c.name })),
      ownStudentId: progress.student.studentId,
      ownEmail: progress.student.email,
    }),
    text,
  };

  const respond = async (reply, mode, results = []) => {
    await saveTurn(session, text, reply);
    return { sessionId: String(session._id), reply, mode, plan: planFor(results), links: linksFor(results) };
  };

  if (parsed.intents.includes('other_student')) return respond(OTHER_STUDENT_REFUSAL, 'guardrail');

  const choice = toolsForIntent(parsed, session);
  if (choice.direct === 'reset') {
    session.plannerState = { targetGpa: null, numTerms: null, constraints: [], lastPlan: null, pendingPlan: null };
    return respond('Done, I cleared your GPA target and grade caps. Tell me a new target whenever you like.', 'rules');
  }
  if (choice.direct === 'accept') return respond(acceptReply(session.plannerState?.lastPlan), 'rules');

  let results = [];
  for (const call of choice.calls) results.push(await runTool(ctx, call.name, call.args));

  if (results.length === 0) {
    try {
      const chosen = await modelChoosesTools(ctx, session, parsed);
      results = chosen.results;
      if (!results.length) {
        const direct = chosen.directReply;
        const grounded = direct && isGrounded(direct, text);
        return respond(grounded ? direct : HELP_TEXT, grounded ? 'llm' : 'fallback');
      }
    } catch {
      return respond(HELP_TEXT, 'fallback');
    }
  }

  const draft = composeDraft(results) || HELP_TEXT;
  const onlyClarification = results.every((r) => r.name === 'plan_gpa' && r.result?.needsClarification);
  if (onlyClarification) return respond(draft, 'rules', results);
  // GPA plans are sent in the exact built-in wording: a small model rewording them can turn
  // "best case 0.7" into "projected 0.7" or add caps and retakes that do not exist.
  if (planFor(results)) return respond(draft, 'rules', results);

  let worded;
  try {
    worded = await reword(text, draft);
  } catch {
    worded = { reply: draft, mode: 'fallback' };
  }
  return respond(worded.reply, worded.mode, results);
}

/** Returns the stored history of one of the user's own sessions. */
export async function getChatSession({ userId, sessionId }) {
  if (!mongoose.isValidObjectId(sessionId)) throw new AppError('Invalid chat session id.', 400);
  const session = await ChatSession.findOne({ _id: sessionId, user: userId }).lean();
  if (!session) throw new AppError('Chat session not found.', 404);
  return {
    sessionId: String(session._id),
    messages: session.messages.map((m) => ({ role: m.role, content: m.content, createdAt: m.createdAt })),
    plannerState: {
      targetGpa: session.plannerState?.targetGpa ?? null,
      constraints: session.plannerState?.constraints ?? [],
    },
  };
}

export async function deleteChatSession({ userId, sessionId }) {
  if (!mongoose.isValidObjectId(sessionId)) throw new AppError('Invalid chat session id.', 400);
  const result = await ChatSession.deleteOne({ _id: sessionId, user: userId });
  if (result.deletedCount === 0) throw new AppError('Chat session not found.', 404);
  return { deleted: true };
}

/** Whether the local model is ready; also starts loading it into memory. */
export async function getChatStatus() {
  const status = await llm.status();
  if (status.available) llm.warmUp?.();
  return {
    provider: llm.provider,
    model: llm.model,
    available: status.available,
    reason: status.reason ?? null,
    mode: status.available ? 'llm' : 'fallback',
  };
}
