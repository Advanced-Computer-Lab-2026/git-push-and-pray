import { randomInt } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askJson } from '../llm/jsonLlm.js';
import { validateQuestions, validateReport } from './aiSchemas.js';

/**
 * The Peer Tutor Program's use of the LLM (the HTTP client, provider settings and free-tier
 * queue live in ../llm/jsonLlm.js; see there for LLM_URL, LLM_MODEL and LLM_API_KEY).
 *
 * Output is requested as strict JSON and validated. Only material text, questions and answers
 * are sent, never names, ids or grades. If the LLM cannot be reached after retries, the demo
 * fixtures in server/seed/peerTutor are used and marked source 'fixture'.
 */
const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../seed/peerTutor');
const readFixture = async (name) => JSON.parse(await fs.readFile(path.join(FIXTURE_DIR, name), 'utf8'));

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

/**
 * Removes letter labels the model may put on options ("A. ", "b) ") — options are shuffled later, so
 * labels would be wrong — and drops questions whose options repeat each other.
 */
function tidy(questions) {
  return questions
    .map((question) => ({ ...question, options: question.options.map((option) => option.replace(/^[A-Fa-f][.):]\s+/, '').trim()) }))
    .filter((question) => new Set(question.options.map((option) => option.toLowerCase().replace(/\W+/g, ' ').trim())).size === question.options.length);
}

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

/** Returns { questions, source: 'llm' | 'fixture', model?: 'hosted' | 'local', error? }. */
export async function generateQuestions(materialText, topics) {
  const meta = {};
  try {
    const questions = await askJson(
      TEST_PROMPT,
      JSON.stringify({ topics, material: materialText.slice(0, 20000) }),
      (raw) => {
        const aligned = alignTopics(tidy(validateQuestions(raw)), topics);
        const missing = topics.filter((topic) => !aligned.some((question) => question.topic === topic));
        if (missing.length) throw new Error(`The LLM skipped topics: ${missing.join(', ')}.`);
        return aligned;
      },
      // A practice test is a background job: wait for the stronger hosted model rather than use the
      // small local one, which is only the fallback when the hosted model is unavailable.
      { meta, preferHosted: true },
    );
    return { questions: polish(questions), source: 'llm', model: meta.provider };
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
    const report = await askJson(REPORT_PROMPT, JSON.stringify({ topicScores, items }), (raw) => validateReport(raw, topics), { preferHosted: true });
    // Topics under 60% are always weak, even if the model leaves one out.
    return { weakTopics: [...new Set([...ruleWeak, ...report.weakTopics])], summary: report.summary, source: 'llm' };
  } catch {
    const fixture = await readFixture('analysisReport.json');
    return { weakTopics: ruleWeak, summary: fixture.summary, source: 'fixture' };
  }
}
