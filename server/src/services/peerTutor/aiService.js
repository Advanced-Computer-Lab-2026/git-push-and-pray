import { randomInt } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../../config/env.js'; // loads server/.env
import { validateQuestions, validateReport } from './aiSchemas.js';

/**
 * The only file that talks to the LLM for the Peer Tutor Program.
 *
 * Default provider: Pollinations.ai, a free hosted LLM with an OpenAI-compatible API that needs
 * no account, no API key and no local install, so it works on any machine that has the repo.
 * Any OpenAI-compatible provider can be used instead through server/.env:
 *   PEER_TUTOR_LLM_URL      full chat-completions URL
 *   PEER_TUTOR_LLM_MODEL    model name
 *   PEER_TUTOR_LLM_API_KEY  optional bearer key
 *
 * Output is requested as strict JSON and validated. Only material text, questions and answers
 * are sent, never names, ids or grades. If the LLM cannot be reached after retries, the demo
 * fixtures in server/seed/peerTutor are used and marked source 'fixture'.
 */
const config = () => ({
  url: process.env.PEER_TUTOR_LLM_URL || 'https://text.pollinations.ai/openai',
  model: process.env.PEER_TUTOR_LLM_MODEL || 'openai',
  apiKey: process.env.PEER_TUTOR_LLM_API_KEY || '',
  timeoutMs: Number(process.env.PEER_TUTOR_LLM_TIMEOUT_MS || 90000),
  attempts: Math.max(1, Number(process.env.PEER_TUTOR_LLM_ATTEMPTS || 3)),
});

const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../seed/peerTutor');
const readFixture = async (name) => JSON.parse(await fs.readFile(path.join(FIXTURE_DIR, name), 'utf8'));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function requestJson(system, user) {
  const { url, model, apiKey, timeoutMs } = config();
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

// The keyless free tier allows one reply every 45 s per IP, and every user shares the server's IP.
// LLM calls therefore run one at a time, spaced out on the keyless tier, and honour "Retry after Ns".
const FREE_TIER_SPACING_MS = 46_000;
const RATE_LIMIT_STATUSES = new Set([402, 429]);
let queue = Promise.resolve();
let lastReplyAt = 0;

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
 */
function askJson(system, user, parse) {
  return enqueue(async () => {
    const { attempts, apiKey } = config();
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (!apiKey) await wait(Math.max(0, lastReplyAt + FREE_TIER_SPACING_MS - Date.now()));
      try {
        const raw = await requestJson(system, user);
        lastReplyAt = Date.now();
        return parse(raw);
      } catch (error) {
        lastError = error;
        const retryable = !error.status || error.status >= 500 || RATE_LIMIT_STATUSES.has(error.status);
        if (!retryable || attempt === attempts) break;
        await wait(retryDelay(error, attempt));
      }
    }
    throw lastError;
  });
}

const TEST_PROMPT = `You are an experienced university teaching assistant writing a multiple-choice practice test.
Rules:
- Use ONLY facts stated in the material. Never rely on outside knowledge.
- Write between 2 and 3 questions for EVERY topic in the list (so every topic is assessed), 6 to 15 questions in total.
- Each question tests one idea, is unambiguous, and has exactly one correct option.
- Give 4 options. Wrong options must be plausible misconceptions of the same type and length as the correct one.
- Do not use "all of the above", "none of the above", or options that repeat the question.
- Mix recall questions with applied ones (e.g. "what happens if...", small worked examples).
- "topic" must be copied exactly from the topic list.
Reply with JSON only, in this shape:
{"questions":[{"q":"question text","options":["A","B","C","D"],"answer":0,"topic":"one of the topics"}]}
where "answer" is the zero-based index of the correct option.`;

/** Maps the LLM's topic labels onto the advisor's topics (case-insensitive); unknown topics fail validation. */
function alignTopics(questions, topics) {
  const byKey = new Map(topics.map((topic) => [topic.toLowerCase(), topic]));
  return questions.map((question) => {
    const topic = byKey.get(question.topic.toLowerCase());
    if (!topic) throw new Error(`The LLM used an unknown topic "${question.topic}".`);
    return { ...question, topic };
  });
}

/** Removes duplicate questions and shuffles options so the correct answer is not always in the same position. */
function polish(questions) {
  const seen = new Set();
  return questions
    .filter((question) => {
      const key = question.q.toLowerCase().replace(/\W+/g, ' ').trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((question) => {
      const order = question.options.map((_, index) => index);
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = randomInt(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
      return { ...question, options: order.map((index) => question.options[index]), answer: order.indexOf(question.answer) };
    });
}

/** Returns { questions, source: 'llm' | 'fixture', error? }. */
export async function generateQuestions(materialText, topics) {
  try {
    const questions = await askJson(
      TEST_PROMPT,
      JSON.stringify({ topics, material: materialText.slice(0, 20000) }),
      (raw) => {
        const aligned = alignTopics(validateQuestions(raw), topics);
        const missing = topics.filter((topic) => !aligned.some((question) => question.topic === topic));
        if (missing.length) throw new Error(`The LLM skipped topics: ${missing.join(', ')}.`);
        return aligned;
      },
    );
    return { questions: polish(questions), source: 'llm' };
  } catch (error) {
    return { questions: validateQuestions(await readFixture('practiceTest.json')), source: 'fixture', error: error.message };
  }
}

const REPORT_PROMPT = `You are a supportive university tutor analysing one student's practice test.
You get the score per topic (percent) and, for each question, its topic, the question, the student's answer and the correct answer.
Reply with JSON only: {"weakTopics":["topic"],"summary":"text"}.
- "weakTopics": topics (copied exactly from the topic scores) where the student needs work; always include every topic below 60%.
- "summary": 3 to 5 sentences in second person. Name the specific misconceptions shown by the wrong answers,
  say what to review for each weak topic, and suggest one concrete exercise to do with a peer tutor.
  Be encouraging and specific. Do not mention letter grades or compare with other students.`;

/** Returns { weakTopics, summary, source }. topicScores: { topic: percent }. */
export async function analyseAttempt({ questions, answers, topicScores }) {
  const topics = Object.keys(topicScores);
  const ruleWeak = topics.filter((topic) => topicScores[topic] < 60);
  try {
    const items = questions.map((q, i) => ({
      topic: q.topic,
      question: q.q,
      studentAnswer: answers[i] >= 0 ? q.options[answers[i]] : '(no answer)',
      correctAnswer: q.options[q.answer],
    }));
    const report = await askJson(REPORT_PROMPT, JSON.stringify({ topicScores, items }), (raw) => validateReport(raw, topics));
    // Topics under 60% are always weak, even if the model leaves one out.
    return { weakTopics: [...new Set([...ruleWeak, ...report.weakTopics])], summary: report.summary, source: 'llm' };
  } catch {
    const fixture = await readFixture('analysisReport.json');
    return { weakTopics: ruleWeak, summary: fixture.summary, source: 'fixture' };
  }
}
