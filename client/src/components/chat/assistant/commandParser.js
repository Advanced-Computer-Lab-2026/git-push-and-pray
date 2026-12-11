// "Do it for me" assistant: instant, rule-based understanding of typed or spoken commands.
// Pure functions only (no React, no network), so they are easy to test.

export const normalize = (text) => String(text || '')
  .toLowerCase()
  .replace(/[’']/g, '')
  .replace(/[^a-z0-9@.+\-/ ]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const YES = /^(yes|yeah|yep|yup|sure|confirm|confirmed|ok|okay|do it|go ahead|proceed|please do|correct|right)\b/;
const NO = /^(no|nope|cancel|stop|never ?mind|abort|dont|do not|forget it)\b/;

export const isYes = (text) => YES.test(normalize(text));
export const isNo = (text) => NO.test(normalize(text));

// ---- Value extractors (return null when the value is not in the text) ----

export function extractCourseCode(text) {
  const match = /\b([a-z]{2,5})\s?-?(\d{3,4})\b/i.exec(String(text || ''));
  return match ? `${match[1].toUpperCase()} ${match[2]}` : null;
}

export function extractEmail(text) {
  const match = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.exec(String(text || ''));
  return match ? match[0].toLowerCase() : null;
}

export function extractStudentId(text) {
  const match = /\b\d{2}-\d{4,5}\b/.exec(String(text || ''));
  return match ? match[0] : null;
}

const WORD_NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export function extractNumber(text) {
  const clean = normalize(text);
  const digits = /(?:^|\s)(\d+(?:\.\d+)?)(?:\s|$)/.exec(clean);
  if (digits) return Number(digits[1]);
  const word = clean.split(' ').find((token) => token in WORD_NUMBERS);
  return word ? WORD_NUMBERS[word] : null;
}

export function extractChoice(text, choices) {
  const clean = normalize(text);
  const found = choices.find((choice) => choice.words.some((word) => clean.includes(word)));
  return found ? found.value : null;
}

/** Picks an option by number ("2", "the second one") or by words of its label. */
export function pickOption(text, options) {
  const clean = normalize(text);
  const ordinals = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const ordinal = ordinals.findIndex((word) => clean.includes(word));
  if (ordinal >= 0 && options[ordinal]) return options[ordinal];
  const number = extractNumber(clean);
  if (Number.isInteger(number) && options[number - 1] && clean.length <= 12) return options[number - 1];
  const scored = options
    .map((option) => {
      const words = normalize(option.label).split(' ').filter((w) => w.length > 2);
      return { option, score: words.filter((w) => clean.includes(w)).length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.length && (scored.length === 1 || scored[0].score > scored[1].score) ? scored[0].option : null;
}

// ---- Matching commands to actions and pages ----

/**
 * Each action has `match`: a list of word groups. Every group needs at least one phrase in the
 * text. The action whose matched phrases are longest (most specific) wins.
 */
export function matchAction(text, actions) {
  const clean = ` ${normalize(text)} `;
  let best = null;
  for (const action of actions) {
    let score = 0;
    const allGroupsHit = action.match.every((group) => {
      const hit = group.filter((phrase) => clean.includes(` ${phrase} `) || clean.includes(` ${phrase}`));
      if (!hit.length) return false;
      score += Math.max(...hit.map((phrase) => phrase.length));
      return true;
    });
    if (allGroupsHit && (!best || score > best.score)) best = { action, score };
  }
  return best?.action || null;
}

const NAVIGATE = /^(please )?(open|go to|goto|show( me)?|take me to|navigate to|view|bring up|display|i want to see)\b/;

/** Matches "open my wallet" / "go to slot changes" to one of the user's pages. */
export function matchPage(text, pages, { requireVerb = true } = {}) {
  const clean = normalize(text);
  if (requireVerb && !NAVIGATE.test(clean)) return null;
  const rest = clean.replace(NAVIGATE, '').replace(/\b(the|my|page|tab|screen|please|me)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return null;
  let best = null;
  for (const page of pages) {
    const label = normalize(page.label);
    const words = [...new Set([...label.split(' '), ...(page.keywords || [])])].filter((w) => w.length > 2);
    const hits = words.filter((w) => rest.includes(w)).length;
    const exact = rest === label || rest.includes(label) ? 10 : 0;
    const score = exact + hits / Math.max(1, words.length) + hits;
    if (hits && (!best || score > best.score)) best = { page, score };
  }
  return best?.page || null;
}
