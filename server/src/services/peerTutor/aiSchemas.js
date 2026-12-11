// Strict validators for AI JSON output (and for advisor edits of AI tests).
// Each returns a clean object with only the allowed fields, or throws a descriptive Error.

const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

export function validateQuestions(raw, { min = 3, max = 30 } = {}) {
  const list = Array.isArray(raw) ? raw : raw?.questions;
  if (!Array.isArray(list) || list.length < min || list.length > max) {
    throw new Error(`questions must be an array of ${min} to ${max} items.`);
  }
  return list.map((item, index) => {
    const where = `questions[${index}]`;
    if (!isText(item?.q, 500)) throw new Error(`${where}.q must be non-empty text.`);
    if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 6 || !item.options.every((o) => isText(o, 200))) {
      throw new Error(`${where}.options must be 2 to 6 non-empty strings.`);
    }
    if (!Number.isInteger(item.answer) || item.answer < 0 || item.answer >= item.options.length) {
      throw new Error(`${where}.answer must be the index of the correct option.`);
    }
    if (!isText(item.topic, 80)) throw new Error(`${where}.topic must be non-empty text.`);
    return { q: item.q.trim(), options: item.options.map((o) => o.trim()), answer: item.answer, topic: item.topic.trim() };
  });
}

export function validateReport(raw, knownTopics) {
  if (!raw || typeof raw !== 'object') throw new Error('report must be an object.');
  if (!Array.isArray(raw.weakTopics) || !raw.weakTopics.every((t) => isText(t, 80))) {
    throw new Error('weakTopics must be an array of strings.');
  }
  if (!isText(raw.summary, 2000)) throw new Error('summary must be non-empty text.');
  const known = new Set(knownTopics);
  return { weakTopics: [...new Set(raw.weakTopics.map((t) => t.trim()))].filter((t) => known.has(t)), summary: raw.summary.trim() };
}
