import { randomInt } from 'node:crypto';
import { askJson } from '../llm/jsonLlm.js';
import { validateQuestions, validateReport } from './aiSchemas.js';

/**
 * The Peer Tutor Program's use of the LLM (the HTTP client, provider settings and free-tier
 * queue live in ../llm/jsonLlm.js; see there for LLM_URL, LLM_MODEL and LLM_API_KEY).
 *
 * Output is requested as strict JSON and validated. Only material text, questions and answers
 * are sent, never names, ids or grades. Practice tests are always written by the LLM: if it cannot
 * be reached, generation fails with the reason so the advisor can try again.
 */
const MAX_MATERIAL_CHARS = 20000;
const MAX_QUESTIONS = 30;
// Writing a whole test is a background job: give the local model room to finish it.
const LONG_JOB = { localTimeoutMs: 240_000, maxTokens: 6000 };

const TEST_PROMPT = `You are an experienced university teaching assistant writing a multiple-choice practice test from course material.
Rules:
- Use ONLY facts stated in the material. Never rely on outside knowledge. If the material says little about a topic, ask about what it does say.
- Write exactly the requested number of questions for EVERY topic in the list, so every topic is assessed.
- Each question tests one idea, is unambiguous, and has exactly one correct option according to the material.
- Give 4 options without letter labels. Wrong options must be plausible misconceptions of the same type and length as the correct one.
- Do not use "all of the above", "none of the above", or options that repeat the question.
- Mix recall questions with applied ones (e.g. "what happens if...", small worked examples), and do not ask the same thing twice.
- "topic" must be copied exactly from the topic list.
Reply with JSON only, in this shape:
{"questions":[{"q":"question text","options":["first","second","third","fourth"],"answer":0,"topic":"one of the topics"}]}
where "answer" is the zero-based index of the correct option.`;

const CHECK_PROMPT = `You are checking the answer key of a multiple-choice practice test against the course material.
For each question, pick the option the material shows to be correct. Use null when the material does not support
any option, or when more than one option is correct.
Reply with JSON only: {"answers":[0, 2, null, ...]} with one zero-based option index (or null) per question, in order.`;

const key = (text) => String(text).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Maps the model's topic label onto one of the advisor's topics: exact, then loose, then by containment. */
function matchTopic(label, topics) {
  const wanted = key(label);
  if (!wanted) return null;
  const exact = topics.find((topic) => key(topic) === wanted);
  if (exact) return exact;
  const close = topics.filter((topic) => key(topic).includes(wanted) || wanted.includes(key(topic)));
  return close.length === 1 ? close[0] : null;
}

/** The model may give the answer as a letter, a numeric string or the option's text. */
function answerIndex(answer, options) {
  if (Number.isInteger(answer)) return answer;
  const text = String(answer ?? '').trim();
  if (/^\d+$/.test(text)) return Number(text);
  if (/^[A-Fa-f]$/.test(text)) return text.toUpperCase().charCodeAt(0) - 65;
  const byText = options.findIndex((option) => key(option) === key(text.replace(/^[A-Fa-f][.):]\s+/, '')));
  return byText >= 0 ? byText : -1;
}

/**
 * Cleans one question from the model, or returns null when it is unusable: removes letter labels
 * ("A. ", "b) ") since options are shuffled later, and drops questions with repeated options.
 */
function cleanQuestion(item, topics) {
  if (!item || typeof item !== 'object' || !Array.isArray(item.options)) return null;
  const options = item.options.map((option) => String(option ?? '').replace(/^[A-Fa-f][.):]\s+/, '').trim());
  const topic = matchTopic(item.topic ?? '', topics);
  if (!topic) return null;
  try {
    const [question] = validateQuestions([{ q: item.q ?? item.question, options, answer: answerIndex(item.answer, options), topic }], { min: 1, max: 1 });
    return new Set(question.options.map(key)).size === question.options.length ? question : null;
  } catch {
    return null;
  }
}

/** Reads the model's reply leniently: bad questions are dropped, but a reply with too few usable ones is retried. */
function readDraft(raw, topics) {
  const list = Array.isArray(raw) ? raw : raw?.questions;
  if (!Array.isArray(list)) throw new Error('The AI reply had no questions.');
  const questions = list.map((item) => cleanQuestion(item, topics)).filter(Boolean);
  if (questions.length < Math.min(3, topics.length)) throw new Error('The AI reply had too few usable questions.');
  return questions;
}

const perTopicCount = (topicCount) => Math.max(1, Math.min(3, Math.floor(MAX_QUESTIONS / topicCount)));

function draftQuestions(material, topics, meta) {
  const perTopic = perTopicCount(topics.length);
  return askJson(
    TEST_PROMPT,
    JSON.stringify({ questionsPerTopic: perTopic, topics, material }),
    (raw) => readDraft(raw, topics),
    // A practice test is a background job: wait for the stronger hosted model rather than use the
    // small local one, which is only the fallback when the hosted model is unavailable.
    { meta, preferHosted: true, ...LONG_JOB },
  );
}

/** Removes repeated questions and keeps at most 3 per topic and 30 in total. */
function dedupe(questions) {
  const seen = new Set();
  const perTopic = {};
  return questions.filter((question) => {
    const id = key(question.q);
    if (seen.has(id) || (perTopic[question.topic] || 0) >= 3) return false;
    seen.add(id);
    perTopic[question.topic] = (perTopic[question.topic] || 0) + 1;
    return true;
  }).slice(0, MAX_QUESTIONS);
}

/**
 * A second pass in which the model answers the questions from the material without seeing the key.
 * A question whose key disagrees is removed when its topic has other questions, otherwise kept for
 * the advisor to fix. Returns { questions, notes }.
 */
async function checkAnswers(material, questions) {
  let answers;
  try {
    answers = await askJson(
      CHECK_PROMPT,
      JSON.stringify({ material, questions: questions.map(({ q, options }) => ({ q, options })) }),
      (raw) => {
        if (!Array.isArray(raw?.answers) || raw.answers.length !== questions.length) throw new Error('The answer check did not cover every question.');
        return raw.answers.map((answer) => (answer === null ? null : answerIndex(answer, [])));
      },
      { preferHosted: true, ...LONG_JOB, maxTokens: 400 },
    );
  } catch {
    return { questions, notes: ['The AI could not double-check the answer key this time. Review the answers before approving.'] };
  }
  const doubtful = questions.filter((question, index) => answers[index] !== question.answer);
  const notes = [];
  const kept = questions.filter((question) => {
    if (!doubtful.includes(question)) return true;
    const topicHasOthers = questions.some((other) => other !== question && other.topic === question.topic && !doubtful.includes(other));
    if (!topicHasOthers) notes.push(`Check the answer to "${question.q}": the AI's own check did not agree with it.`);
    return !topicHasOthers;
  });
  const removed = questions.length - kept.length;
  if (removed) notes.unshift(`${removed} question${removed === 1 ? ' was' : 's were'} removed because the AI's check of the material did not agree with the answer.`);
  return { questions: kept, notes };
}

/** Shuffles options so the correct answer is not always in the same position. */
function shuffleOptions(questions) {
  return questions.map((question) => {
    const order = question.options.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    return { ...question, options: order.map((index) => question.options[index]), answer: order.indexOf(question.answer) };
  });
}

/**
 * Writes a practice test from the material with the LLM. Topics the first reply missed get a second,
 * focused request, and the answer key is checked against the material.
 * Returns { questions, source: 'llm', model: 'hosted' | 'local', notes }; throws when the LLM cannot write one.
 */
export async function generateQuestions(materialText, topics) {
  const material = materialText.slice(0, MAX_MATERIAL_CHARS);
  const meta = {};
  let questions = await draftQuestions(material, topics, meta);
  const missing = () => topics.filter((topic) => !questions.some((question) => question.topic === topic));
  // Small local models often skip topics in a combined request, so each missing topic gets its own.
  for (const topic of missing()) {
    try {
      questions = questions.concat(await draftQuestions(material, [topic], {}));
    } catch {
      // keep what the earlier replies gave; the note below tells the advisor
    }
  }
  const checked = await checkAnswers(material, dedupe(questions));
  if (checked.questions.length < 1) throw new Error('The AI did not write any usable questions from this material.');
  const notes = [...checked.notes];
  const uncovered = topics.filter((topic) => !checked.questions.some((question) => question.topic === topic));
  if (uncovered.length) notes.push(`No questions for: ${uncovered.join(', ')}. The material may not cover ${uncovered.length === 1 ? 'it' : 'them'}; add questions by hand or upload more material.`);
  return { questions: shuffleOptions(checked.questions), source: 'llm', model: meta.provider, notes };
}

const REPORT_PROMPT = `You are a supportive university tutor analysing one student's practice test.
You get the score per topic (percent) and, for each question, its topic, the question, the student's answer and the correct answer.
Reply with JSON only: {"weakTopics":["topic"],"summary":"text"}.
- "weakTopics": topics (copied exactly from the topic scores) where the student needs work; always include every topic below 60%.
- "summary": 3 to 5 sentences in second person. Name the specific misconceptions shown by the wrong answers,
  say what to review for each weak topic, and suggest one concrete exercise to do with a peer tutor.
  Be encouraging and specific. Do not mention letter grades or compare with other students.`;

/** Returns { weakTopics, summary, source: 'llm' }; throws when the LLM cannot write the report. */
export async function analyseAttempt({ questions, answers, topicScores }) {
  const topics = Object.keys(topicScores);
  const ruleWeak = topics.filter((topic) => topicScores[topic] < 60);
  const items = questions.map((q, i) => ({
    topic: q.topic,
    question: q.q,
    studentAnswer: answers[i] >= 0 ? q.options[answers[i]] : '(no answer)',
    correctAnswer: q.options[q.answer],
  }));
  const report = await askJson(REPORT_PROMPT, JSON.stringify({ topicScores, items }), (raw) => validateReport(raw, topics), { preferHosted: true, localTimeoutMs: 120_000, maxTokens: 800 });
  // Topics under 60% are always weak, even if the model leaves one out.
  return { weakTopics: [...new Set([...ruleWeak, ...report.weakTopics])], summary: report.summary, source: 'llm' };
}

/** The report when the LLM is unavailable: built from this attempt's own topic scores. */
export function ruleReport(topicScores) {
  const entries = Object.entries(topicScores).sort((a, b) => a[1] - b[1]);
  const weak = entries.filter(([, score]) => score < 60);
  const list = (items) => items.map(([topic, score]) => `${topic} (${score}%)`).join(', ');
  const strong = entries.filter(([, score]) => score >= 80);
  const parts = weak.length
    ? [`Focus your next tutoring session on ${list(weak)}.`, 'Go through the questions you missed in these topics with your tutor and explain each correct answer in your own words.']
    : ['You scored at least 60% in every topic.', `Use your tutoring time to strengthen ${list(entries.slice(0, 1))}.`];
  if (strong.length) parts.push(`You did well in ${list(strong)}.`);
  return { weakTopics: weak.map(([topic]) => topic), summary: parts.join(' '), source: 'rules' };
}
