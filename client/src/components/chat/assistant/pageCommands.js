import { normalize, pickOption } from './commandParser';

const named = (element) => {
  const labelIds = element.getAttribute('aria-labelledby')?.split(/\s+/) || [];
  const label = element.labels?.[0]?.cloneNode(true);
  label?.querySelectorAll('select, textarea, input').forEach((field) => field.remove());
  const referenced = labelIds.map((id) => document.getElementById(id)?.textContent).filter(Boolean).join(' ');
  return (element.getAttribute('aria-label') || referenced || label?.textContent ||
    (element.matches('button, a, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"]') && element.textContent) ||
    (element.matches('input[type="submit"], input[type="button"]') && element.value) ||
    element.title || element.placeholder || '').trim().replace(/\s+/g, ' ');
};

function available(element) {
  return !element.matches(':disabled, [readonly]') && !element.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"], .chat-widget') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
}

function controls(click) {
  const dialog = Array.from(document.querySelectorAll('[role="dialog"], dialog[open]')).filter(available).at(-1);
  const root = dialog || document.querySelector('#workspace-content');
  if (!root) return [];
  const selector = click ? 'button, a[href], [role="button"], [role="tab"], summary, [role="switch"], [role="checkbox"], input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"]' :
    'select, textarea, input:not([type]), input:is([type="text"],[type="search"],[type="number"],[type="email"],[type="date"],[type="time"],[type="datetime-local"],[type="tel"],[type="url"],[type="month"],[type="week"],[type="range"])';
  return Array.from(root.querySelectorAll(selector)).filter(available).filter((el) =>
    named(el) && !/password|card number|credit card|security code|cvc|cvv|cc-|one-time-code/i.test([named(el), el.name, el.autocomplete].join(' ')));
}

const rowText = (el) => el.closest('tr, li')?.innerText?.replace(/\s+/g, ' ').trim() || '';
const identity = (el) => [location.href, named(el), rowText(el), el.getAttribute('href')].join('|');

// Operate the mounted, role-gated page using its normal form handlers and validation.
export function pageCommand(text) {
  const result = /^(?:please )?(?:open|show|view) (?:the )?(?:(first|second|third|fourth|fifth|last|\d+)(?:st|nd|rd|th)? (?:student|result|one)(?:'s details)?|(?:student|result)(?: number)? (\d+)|their (?:details|profile))\s*[.!?]?$/i.exec(text);
  if (result) {
    const links = controls(true).filter((el) => el.matches('.student-directory-name, .advisee-student-link'));
    if (!links.length) return { reply: 'Search for students first, then choose a result.' };
    const options = links.map((el) => ({ value: el, label: [el.textContent.trim(), el.closest('tr')?.textContent.match(/\d{2}-\d{4,5}/)?.[0]].filter(Boolean).join(' ') }));
    const position = result[1] || result[2];
    const picked = position === 'last' ? options.at(-1) : position && pickOption(position, options);
    if (position && !picked) return { reply: 'That result is outside the current page. Which visible student would you like?' };
    const snapshots = new Map(links.map((el) => [el, identity(el)]));
    return { action: {
      params: [{ name: 'student', extract: () => null, resolve: async () => picked || (options.length === 1 ? options[0] : { ask: 'Which student would you like to open?', options }) }],
      run: async ({ student }) => {
        if (!controls(true).includes(student) || snapshots.get(student) !== identity(student)) return { reply: 'The student list changed. Please choose a result again.' };
        student.click();
        return { reply: 'Opening details for ' + student.textContent.trim() + '.' };
      },
    } };
  }
  const toggle = /^(?:please )?(check|uncheck|enable|disable) (.+?)[.!?]?$/i.exec(text);
  const selection = /^(?:please )?(?:select|choose) (.+?) (?:in|for|from) (.+?)[.!?]?$/i.exec(text);
  const click = toggle || /^(?:please )?(?:click|press|tap) (.+?)\s*[.!]?$/i.exec(text);
  const fill = /^(?:please )?(?:fill|set) (.+?) (?:to|with) (.+)$/i.exec(text);
  const listing = /^(?:list|show)(?: me)? (?:the )?(?:page controls|buttons and fields)[.!]?$/i.test(text);
  const choicesFor = /^(?:list|show)(?: me)? (?:the )?(?:choices|options) for (.+?)[.!?]?$/i.exec(text);
  if (choicesFor) {
    const select = controls(false).filter((el) => el.tagName === 'SELECT' && normalize(named(el)).replace(/^filter by /, '') === normalize(choicesFor[1]).replace(/^filter by /, ''));
    if (select.length !== 1) return { reply: 'Choose a uniquely named list on the current page.' };
    return { reply: 'Available choices: ' + Array.from(select[0].options).filter((o) => !o.matches(':disabled')).map((o) => o.text).join(', ') };
  }
  if (listing) {
    const labels = [...new Set([...controls(true), ...controls(false)].map(named))];
    return { reply: labels.length ? labels.join(', ') : 'There are no available controls on this page.' };
  }
  if (!click && !fill && !selection) return null;
  const label = normalize(toggle?.[2] || selection?.[2] || (click || fill)[1]);
  const candidates = controls(Boolean(click)).filter((el) => (normalize(named(el)) === label || normalize(named(el)).replace(/^filter by /, '') === label) && (!selection || el.tagName === 'SELECT') && (!toggle || el.matches('input[type="checkbox"], [role="switch"], [role="checkbox"]')));
  if (!candidates.length) {
    if (!click && /^set /i.test(text)) return null;
    return { reply: 'I could not find that control here. Say "list page controls" for the available names.' };
  }
  const value = selection?.[1] || fill?.[2];
  const options = candidates.map((el) => ({ value: el, label: rowText(el) || named(el) }));
  const snapshots = new Map(candidates.map((el) => [el, identity(el)]));
  return { action: {
    id: 'page_control',
    params: [{ name: 'control', extract: () => null, resolve: async () => options.length === 1 ? options[0] : { ask: 'Which control did you mean?', options } }],
    confirm: ({ control }) => click ? `${toggle ? toggle[1] : 'Press'} "${rowText(control) || named(control)}"?` : `Set "${named(control)}" to "${value}"?`,
    run: async ({ control }) => {
      if (!controls(Boolean(click)).includes(control) || snapshots.get(control) !== identity(control)) {
        return { reply: 'The page changed. Please choose the control again.' };
      }
      if (click) {
        if (toggle) {
          const checked = control.checked ?? (control.getAttribute('aria-checked') === 'true');
          if (checked === /^(check|enable)$/i.test(toggle[1])) return { reply: 'That control is already in the requested state.' };
        }
        control.click();
        return { reply: `Pressed "${named(control)}".` };
      }
      let next = value;
      if (control.tagName === 'SELECT') {
        const options = Array.from(control.options).filter((o) => !o.matches(':disabled'));
        const requested = control.multiple ? value.split(/\s*,\s*|\s+and\s+/i) : [value];
        const choices = requested.map((item) => options.find((o) => normalize(o.text) === normalize(item)));
        if (choices.some((choice) => !choice)) return { reply: 'Choose from: ' + options.map((o) => o.text).join(', ') };
        if (control.multiple) {
          for (const option of options) option.selected = choices.includes(option);
          control.dispatchEvent(new Event('change', { bubbles: true }));
          return { reply: 'Updated the selected values on the form.' };
        }
        next = choices[0].value;
      }
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set;
      const previous = control.value;
      setter.call(control, next);
      if (next && !control.value) {
        setter.call(control, previous);
        return { reply: 'That format was not accepted by the field.' };
      }
      control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      return { reply: `Updated "${named(control)}" on the form.` };
    },
  } };
}
