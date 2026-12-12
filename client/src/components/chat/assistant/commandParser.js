// "Do it for me" assistant: instant, rule-based understanding of typed or spoken commands.
// Pure functions only (no React, no network), so they are easy to test.

export const normalize = (text) => String(text || '')
  .toLowerCase()
  .replace(/[’']/g, '')
  .replace(/[^\p{L}\p{N}@.+\-/ ]+/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const YES = /^(yes|yeah|yep|yup|sure|confirm|confirmed|ok|okay|do it|go ahead|proceed|please do|correct|right)(?: (?:please|do it|go ahead|confirm|thank you|thanks))*[.!?]*$/;
const NO = /^(no|nope|cancel|stop|never ?mind|abort|dont|do not|forget it)\b/;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function phraseMatches(text, phrase) {
  const words = normalize(phrase).split(' ').filter(Boolean);
  if (!words.length) return false;
  const boundary = '[^\\p{L}\\p{N}]';
  const pattern = new RegExp(`(?:^|${boundary})${words.map(escapeRegex).join('\\s+')}(?:s)?(?=$|${boundary})`, 'u');
  return pattern.test(text.trim());
}

export const isYes = (text) => YES.test(normalize(text));
export const isNo = (text) => NO.test(normalize(text));

// ---- Value extractors (return null when the value is not in the text) ----

export function extractCourseCode(text) {
  const digits = { zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
  const spoken = String(text || '').replace(/\b(?:[a-z] ){1,4}[a-z](?=\s+(?:\d|zero|one|two|three|four|five|six|seven|eight|nine))/gi, (letters) => letters.replace(/ /g, ''))
    .replace(/\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)(?:[ -]+(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)){2,3}\b/gi, (words) => words.toLowerCase().split(/[ -]+/).map((word) => digits[word]).join(''));
  const compact = spoken.replace(/\b(\d) (\d) (\d)(?: (\d))?\b/g, (_, a, b, c, d = '') => a + b + c + d);
  const match = /\b([a-z]{2,5})\s?-?(\d{3,4})\b/i.exec(compact);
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

const WORD_NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

export function extractNumber(text) {
  const clean = normalize(text).replace(/[.!?]+$/, '');
  const digits = /(?:^|\s)(\d+(?:\.\d+)?)(?:\s|$)/.exec(clean);
  if (digits) return Number(digits[1]);
  const tokens = clean.replace(/([a-z])-([a-z])/g, '$1 $2').split(' ');
  const start = tokens.findIndex((token) => Object.hasOwn(WORD_NUMBERS, token));
  if (start < 0) return null;
  let group = 0;
  let total = 0;
  for (let i = start; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (Object.hasOwn(WORD_NUMBERS, token)) group += WORD_NUMBERS[token];
    else if (token === 'hundred') group *= 100;
    else if (token === 'thousand') { total += group * 1000; group = 0; }
    else if (token === 'point') {
      const fraction = [];
      for (const digit of tokens.slice(i + 1)) {
        if (!Object.hasOwn(WORD_NUMBERS, digit) || WORD_NUMBERS[digit] > 9) break;
        fraction.push(WORD_NUMBERS[digit]);
      }
      if (!fraction.length) return null;
      group += Number('0.' + fraction.join(''));
      break;
    } else if (token !== 'and') break;
  }
  return (total + group) * (['minus', 'negative'].includes(tokens[start - 1]) ? -1 : 1);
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
  const exact = options.filter((option) => normalize(option.label) === clean);
  if (exact.length === 1) return exact[0];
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
  let tied = false;
  for (const action of actions) {
    let score = 0;
    const allGroupsHit = action.match.every((group) => {
      const hit = group.filter((phrase) => phraseMatches(clean, phrase));
      if (!hit.length) return false;
      score += Math.max(...hit.map((phrase) => phrase.length));
      return true;
    });
    if (allGroupsHit && (!best || score > best.score)) {
      best = { action, score };
      tied = false;
    } else if (allGroupsHit && score === best?.score) {
      tied = true;
    }
  }
  return tied ? null : best?.action || null;
}

const NAVIGATE = /^(?:(?:please|can you|could you)\s+)?(?:open(?: up)?|go to|goto|show(?: me)?|take me to|navigate (?:to|me to)|view|bring (?:up|me to)|display|i want to see)\b/;

/** Matches "open my wallet" / "go to slot changes" to one of the user's pages. */
export function matchPage(text, pages, { requireVerb = true } = {}) {
  const clean = normalize(text);
  if (requireVerb && !NAVIGATE.test(clean)) return null;
  const rest = clean.replace(NAVIGATE, '').replace(/\b(the|my|page|tab|screen|please|me)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return null;
  const ignored = new Set(['a', 'all', 'an', 'current', 'now', 'this', 'up']);
  const tokens = rest.split(/[\s-]+/).filter((token) => !ignored.has(token));
  const matchesWord = (word, candidates) => candidates.has(word) ||
    (word.length > 3 && candidates.has(word.slice(0, -1))) ||
    (word.length > 3 && candidates.has(word + 's'));
  const exactPages = pages.filter((page) =>
    normalize(page.label).split(/[\s-]+/).filter((word) => word.length > 2 && !ignored.has(word)).join(' ') === tokens.join(' '));
  if (exactPages.length === 1) return exactPages[0];
  if (exactPages.length > 1) return null;

  let best = null;
  let tied = false;
  for (const page of pages) {
    const label = normalize(page.label);
    const words = new Set([label, ...(page.keywords || []).map(normalize)]
      .flatMap((value) => value.split(/[\s-]+/))
      .filter((word) => word.length > 2));
    if (tokens.some((word) => !matchesWord(word, words))) continue;
    const hits = tokens.length;
    const labelTokens = label.split(/[\s-]+/).filter((word) => word.length > 2);
    const exact = tokens.join(' ') === labelTokens.join(' ') ? 100 : 0;
    const score = exact + hits / Math.max(1, words.length) + hits;
    if (hits && (!best || score > best.score)) {
      best = { page, score };
      tied = false;
    } else if (hits && score === best?.score) {
      tied = true;
    }
  }
  return tied ? null : best?.page || null;
}
