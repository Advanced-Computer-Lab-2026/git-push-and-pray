import { opportunityApi } from '../../../../services/opportunityService';
import { CATEGORIES, PAY, categoryLabel, formatDate, formatPay, formatPeriod, formatReward, signupStatus } from '../../../../pages/opportunities/opportunityFormat';
import { extractNumber, normalize } from '../commandParser';
import { parseDate } from './admin';
import { ADM, N, S, choiceParam, many, option, plural, textAfter } from './helpers';

const categoryChoices = CATEGORIES.map((category) => ({
  ...category,
  words: [category.value, category.label.toLowerCase()],
}));
const statusChoices = [
  { value: 'open', label: 'open', words: ['open', 'reopen', 'available'] },
  { value: 'closed', label: 'closed', words: ['closed', 'close', 'unavailable'] },
];
const editFields = [
  { value: 'title', label: 'title', words: ['title', 'name'] },
  { value: 'department', label: 'department', words: ['department'] },
  { value: 'category', label: 'category', words: ['category', 'type'] },
  { value: 'description', label: 'description', words: ['description'] },
  { value: 'commitment', label: 'commitment', words: ['commitment', 'schedule', 'hours'] },
  { value: 'startDate', label: 'start date', words: ['start date', 'starting date', 'starts'] },
  { value: 'endDate', label: 'end date', words: ['end date', 'ending date', 'ends'] },
  { value: 'pay', label: 'pay', words: ['pay', 'salary'] },
  { value: 'places', label: 'number of places', words: ['places', 'capacity', 'spots'] },
  { value: 'status', label: 'status', words: ['status', 'open', 'closed'] },
];
const QUERY_STOP_WORDS = new Set([
  'active', 'all', 'available', 'browse', 'completed', 'certificate',
  'download', 'extracurricular', 'for', 'list', 'my', 'open', 'opportunity',
  'opportunities', 'paid', 'sign', 'signup', 'signups', 'the', 'up',
]);

function cleanQuery(value) {
  return String(value ?? '')
    .replace(/^(please\s+)?(sign me up for|sign up for|opt out of|withdraw from|show|list|find|search for|open|download)\s+/i, '')
    .replace(/^(the|an?|my|completed|active|opportunity|sign-up|sign up|certificate)\s+/i, '')
    .replace(/\s+(?:the\s+)?(?:opportunities?|sign-ups?)$/i, '')
    .trim();
}

function searchTerms(value) {
  return normalize(cleanQuery(value)).split(' ').filter((word) => word && !QUERY_STOP_WORDS.has(word)).join(' ');
}

const opportunityFiltersParam = {
  name: 'filters',
  free: true,
  extract: (text) => text,
  resolve: async (value) => {
    const text = String(value ?? '');
    const category = categoryChoices.find((item) => item.words.some((word) => normalize(text).includes(word)));
    const explicitQuery = textAfter(text, ['opportunities in', 'opportunity in', 'about', 'containing', 'mention', 'for']);
    const filterText = explicitQuery || (category
      ? text.replace(new RegExp(`\\b(?:${category.words.join('|')})\\b`, 'ig'), '')
      : text);
    const query = searchTerms(filterText);
    return {
      value: { q: query || undefined, category: category?.value },
      label: category?.label || query || 'all opportunities',
    };
  },
};

function ownSignupParam({ ask, completedOnly = false }) {
  return {
    name: 'signUp',
    free: true,
    ask,
    extract: opportunitySearchExtract,
    resolve: async (value) => {
      const { items = [] } = await opportunityApi.mySignups(1);
      const query = cleanQuery(value);
      let signups = items.filter((signup) => (
        completedOnly ? signup.status === 'completed' : signup.status === 'active'
      ));
      if (query) signups = signups.filter((signup) => matchesQuery(signup.opportunity || {}, query));
      if (!signups.length) {
        return {
          error: completedOnly
            ? 'You do not have a completed opportunity with a certificate available.'
            : 'No matching active opportunity sign-up was found.',
        };
      }
      return many(signups.slice(0, 8).map((signup) => option(
        signup,
        opportunityName(signup.opportunity || { title: 'Opportunity', department: 'department' }),
      )), ask);
    },
  };
}

function opportunitySearchExtract(text) {
  const selected = textAfter(text, ['opportunity called', 'opportunity named', 'sign-up for', 'sign up for', 'for']);
  if (!selected) return cleanQuery(text);
  const target = selected
    .replace(/\s+(?:opportunity|sign-ups?)\s+(?:to|into|as)\s+.+$/i, '')
    .replace(/\s+(?:to|into|as)\s+(?:\d[\d,]*(?:\s+egp)?|open\b|closed\b).*$/i, '');
  return cleanQuery(target);
}

function dateLabel(value) {
  return formatDate(value);
}

function opportunityName(opportunity) {
  return `${opportunity.title} (${opportunity.department})`;
}

function opportunitySummary(opportunity) {
  const places = opportunity.places === null || opportunity.places === undefined
    ? 'no place limit'
    : `${opportunity.placesLeft ?? opportunity.places} places left`;
  return `${opportunity.title} — ${categoryLabel(opportunity.category)}, ${opportunity.department}; ${formatPeriod(opportunity)}; ${formatReward(opportunity)}; ${places}.`;
}

function matchesQuery(item, query, extra = '') {
  if (!query) return true;
  const normalizedQuery = searchTerms(query);
  if (!normalizedQuery) return true;
  const words = normalizedQuery.split(' ').filter((word) => word.length > 2);
  const haystack = normalize(`${item.title || ''} ${item.department || ''} ${item.description || ''} ${extra}`);
  return haystack.includes(normalizedQuery) || (words.length > 0 && words.every((word) => haystack.includes(word)));
}

function opportunityParam({
  name = 'opportunity',
  ask,
  source = 'open',
  endedOnly = false,
  notEndedOnly = false,
}) {
  return {
    name,
    free: true,
    ask,
    extract: opportunitySearchExtract,
    resolve: async (value) => {
      const query = cleanQuery(value);
      const search = searchTerms(query);
      const response = source === 'all'
        ? await opportunityApi.all({ q: search || undefined, page: 1 })
        : await opportunityApi.open({ q: search || undefined, page: 1 });
      let items = response?.items || [];
      if (endedOnly) items = items.filter((opportunity) => opportunity.hasEnded);
      if (notEndedOnly) items = items.filter((opportunity) => !opportunity.hasEnded);
      if (query) items = items.filter((item) => matchesQuery(item, query));

      if (!items.length) {
        if (endedOnly) return { error: 'No matching opportunity has ended yet, so completion cannot be recorded.' };
        if (notEndedOnly) return { error: 'Only opportunities that have not ended can be edited.' };
        return { error: 'No matching opportunity was found.' };
      }

      return many(items.slice(0, 8).map((item) => option(item, opportunityName(item))), ask);
    },
  };
}

function signupParam({ name = 'signUp', opportunity, ask, activeOnly = false }) {
  return {
    name,
    free: true,
    ask,
    extract: (text) => /\b(?:mark|record|confirm)\s+(.+?)\s+as\s+(?:not\s+)?completed\b/i.exec(text)?.[1]
      || textAfter(text, ['student', 'sign-up', 'sign up', 'for']),
    resolve: async (value, context, params) => {
      const selectedOpportunity = opportunity || params.opportunity;
      if (!selectedOpportunity) return { error: 'Select an opportunity before choosing a sign-up.' };
      const result = await opportunityApi.signups(selectedOpportunity._id, 1);
      let items = result?.items || [];
      if (activeOnly) items = items.filter((item) => item.status === 'active');
      const query = cleanQuery(value);
      if (query) {
        items = items.filter((item) => {
          const student = item.student || {};
          return matchesQuery(
            { title: student.fullName, department: item.studentId, description: student.email },
            query,
          );
        });
      }
      if (!items.length) return { error: activeOnly ? 'No active sign-up was found for that opportunity.' : 'No sign-ups were found for that opportunity.' };
      return many(items.slice(0, 8).map((item) => option(
        item,
        [item.student?.fullName, item.studentId].filter(Boolean).join(' — ') || 'Student',
      )), ask);
    },
  };
}

function requiredTextParam(name, ask, markers, maxLength) {
  return {
    name,
    free: true,
    ask,
    extract: (text) => textAfter(text, markers),
    resolve: async (value) => {
      const text = String(value ?? '').trim();
      if (!text) return { ask };
      if (text.length > maxLength) return { ask: `Keep this to ${maxLength} characters or fewer.` };
      return { value: text, label: text };
    },
  };
}

function dateParam(name, ask, markers) {
  return {
    name,
    free: true,
    ask,
    extract: (text) => textAfter(text, markers),
    resolve: async (value) => {
      const parsed = parseDate(value);
      return parsed
        ? { value: parsed, label: dateLabel(parsed) }
        : { ask: 'Please provide a full date, such as 15 September 2027.' };
    },
  };
}

// Volunteering is unpaid: pay 0 stands for a volunteer opportunity.
const VOLUNTEER_WORDS = /\b(unpaid|volunteer(?:ing)?|no pay|free of charge)\b/i;
const UNPAID = { value: 0, label: 'nothing (unpaid volunteering)' };

/** Reads a pay amount in the allowed range, or "unpaid"/"volunteer" for volunteering. */
function resolvePay(value) {
  if (VOLUNTEER_WORDS.test(String(value ?? ''))) return UNPAID;
  const pay = extractNumber(value);
  if (pay === 0) return UNPAID;
  return Number.isInteger(pay) && pay >= PAY.min && pay <= PAY.max
    ? { value: pay, label: formatPay(pay) }
    : { ask: `Pay must be a whole amount from ${PAY.min} to ${PAY.max} EGP, or say "unpaid" for volunteering.` };
}

const payParam = {
  name: 'pay',
  free: true,
  ask: `What is the pay in EGP (${PAY.min} to ${PAY.max})? Say "unpaid" if it is volunteering.`,
  extract: (text) => (VOLUNTEER_WORDS.test(text)
    ? 'unpaid'
    : /\b(?:pay(?:s|ment)?|salary|egp)\s*(?:of|is|:)?\s*(\d[\d,]*)/i.exec(text)?.[1] || null),
  resolve: async (value) => resolvePay(value),
};

const typeForPay = (pay) => (pay === 0 ? 'volunteer' : 'paid');

const placesParam = {
  name: 'places',
  free: true,
  extract: (text) => {
    if (/\b(no limit|unlimited)\b/i.test(text)) return 'unlimited';
    return /\b(?:places|spots|capacity)\s*(?:of|at|to|is|:)?\s*(\d+)\b/i.exec(text)?.[1] || null;
  },
  resolve: async (value) => {
    if (value == null || /\b(no limit|unlimited)\b/i.test(String(value))) return { value: null, label: 'no limit' };
    const places = extractNumber(value);
    return Number.isInteger(places) && places > 0
      ? { value: places, label: String(places) }
      : { ask: 'How many places are available, or should there be no limit?' };
  },
};

const commitmentParam = {
  name: 'commitment',
  free: true,
  extract: (text) => textAfter(text, ['commitment', 'schedule', 'hours per week']),
  resolve: async (value) => {
    const text = String(value ?? '').trim();
    return { value: text, label: text || 'not specified' };
  },
};

function fieldValueParam() {
  return {
    name: 'value',
    free: true,
    ask: 'What should the new value be?',
    extract: (text) => textAfter(text, ['to', 'into', 'as']),
    resolve: async (value, context, { field, opportunity }) => {
      const text = String(value ?? '').trim();
      if (field === 'category') {
        const category = categoryChoices.find((item) => item.words.some((word) => normalize(text).includes(word)));
        return category ? { value: category.value, label: category.label } : { ask: 'Choose childcare, tutoring, events, campus or other.' };
      }
      if (field === 'status') {
        const status = statusChoices.find((item) => item.words.some((word) => normalize(text).includes(word)));
        return status ? { value: status.value, label: status.label } : { ask: 'Should it be open or closed?' };
      }
      if (field === 'startDate' || field === 'endDate') {
        if (field === 'startDate' && opportunity.hasStarted) {
          return { error: 'The start date cannot be changed after the opportunity has started.' };
        }
        const parsed = parseDate(text);
        return parsed ? { value: parsed, label: dateLabel(parsed) } : { ask: 'Please provide a full date, such as 15 September 2027.' };
      }
      if (field === 'pay') return resolvePay(text);
      if (field === 'places') {
        if (/\b(no limit|unlimited)\b/i.test(text)) return { value: null, label: 'no limit' };
        const places = extractNumber(text);
        return Number.isInteger(places) && places > 0
          ? { value: places, label: String(places) }
          : { ask: 'Enter a positive number of places, or say "no limit".' };
      }
      const maxLength = field === 'description' ? 2000 : field === 'commitment' ? 160 : 120;
      if (!text) return { ask: 'What should the new value be?' };
      if (text.length > maxLength) return { ask: `Keep this to ${maxLength} characters or fewer.` };
      return { value: text, label: text };
    },
  };
}

function asDateOnly(value) {
  return String(value || '').slice(0, 10);
}

function signupStudentLabel(signup) {
  const student = signup.student || {};
  return [student.fullName, signup.studentId, signup.status].filter(Boolean).join(' — ');
}

export const OPPORTUNITY_ACTIONS = [
  {
    id: 'list_open_opportunities',
    roles: [S, N],
    description: 'Browse open paid extracurricular opportunities',
    match: [['list', 'show', 'find', 'browse', 'open'], ['opportunities', 'paid work', 'extracurricular']],
    examples: ['Show open opportunities'],
    params: [opportunityFiltersParam],
    confirm: null,
    run: async ({ filters }) => {
      const { items = [], total = items.length } = await opportunityApi.open({ ...filters, page: 1 });
      if (!items.length) return { reply: 'There are no open opportunities right now.', navigate: '/opportunities' };
      const lines = items.slice(0, 8).map(opportunitySummary);
      const more = total > lines.length ? `\nShowing ${lines.length} of ${total}. Open the Opportunities page to browse more.` : '';
      return { reply: `${lines.join('\n')}${more}`, navigate: '/opportunities' };
    },
  },
  {
    id: 'list_my_opportunity_signups',
    roles: [S, N],
    description: 'Show my opportunity sign-ups and their status',
    match: [['show', 'list', 'check', 'view', 'what'], ['my sign-ups', 'my signups', 'my opportunities', 'opportunity sign-ups', 'opportunity signups']],
    examples: ['Show my opportunity sign-ups'],
    params: [opportunityFiltersParam],
    confirm: null,
    run: async () => {
      const { items = [], total = items.length } = await opportunityApi.mySignups(1);
      if (!items.length) return { reply: 'You have no opportunity sign-ups.', navigate: '/opportunities' };
      const lines = items.slice(0, 8).map((signup) => {
        const opportunity = signup.opportunity || {};
        return `${opportunity.title || 'Opportunity'} — ${signupStatus(signup).label}; ${opportunity.startDate ? formatPeriod(opportunity) : 'dates unavailable'}.`;
      });
      const more = total > lines.length ? `\nShowing ${lines.length} of ${total}.` : '';
      return { reply: `${lines.join('\n')}${more}`, navigate: '/opportunities' };
    },
  },
  {
    id: 'sign_up_for_opportunity',
    roles: [S, N],
    description: 'Sign up for an open opportunity and reserve a place',
    match: [['sign me up', 'sign up', 'signup', 'join', 'register for'], ['opportunity', 'extracurricular', 'tutoring', 'childcare', 'events', 'campus']],
    examples: ['Sign me up for the Nursery Tutor opportunity'],
    params: [opportunityParam({ ask: 'Which open opportunity would you like to sign up for?', source: 'open' })],
    confirm: (params, labels) => `Sign up for ${labels.opportunity}? This immediately reserves one place.`,
    run: async ({ opportunity }) => {
      await opportunityApi.signUp(opportunity._id);
      return { reply: `You are signed up for ${opportunity.title}. A place has been reserved. Check your email: you need an interview before your place is confirmed.`, navigate: '/opportunities' };
    },
  },
  {
    id: 'opt_out_of_opportunity',
    roles: [S, N],
    description: 'Opt out of one of my active opportunity sign-ups',
    match: [['opt out', 'withdraw', 'leave', 'cancel'], ['opportunity', 'sign-up', 'sign up']],
    examples: ['Opt out of my Nursery Tutor sign-up'],
    params: [ownSignupParam({ ask: 'Which active opportunity sign-up do you want to opt out of?' })],
    confirm: (params, labels) => `Opt out of ${labels.signUp}? The reserved place will be released.`,
    run: async ({ signUp }) => {
      await opportunityApi.optOut(signUp._id);
      return { reply: `You opted out of ${signUp.opportunity.title}.`, navigate: '/opportunities' };
    },
  },
  {
    id: 'download_opportunity_certificate',
    roles: [S, N],
    description: 'Download the certificate for a completed opportunity',
    match: [['download', 'get'], ['certificate'], ['opportunity', 'sign-up', 'extracurricular', 'tutoring', 'childcare']],
    examples: ['Download my certificate for the completed Nursery Tutor opportunity'],
    params: [ownSignupParam({ ask: 'Which completed opportunity certificate should I download?', completedOnly: true })],
    confirm: null,
    run: async ({ signUp }) => {
      await opportunityApi.downloadCertificate(signUp._id);
      return { reply: `Your certificate for ${signUp.opportunity.title} has been downloaded.` };
    },
  },
  {
    id: 'list_all_opportunities',
    roles: [ADM],
    description: 'Browse all opportunities, including closed ones',
    match: [['list', 'show', 'browse', 'find', 'manage'], ['opportunity', 'opportunities', 'paid work', 'extracurricular']],
    examples: ['List all opportunities'],
    params: [],
    confirm: null,
    run: async ({ filters }) => {
      const { items = [], total = items.length } = await opportunityApi.all({ ...filters, page: 1 });
      if (!items.length) return { reply: 'No opportunities have been created yet.', navigate: '/opportunities/manage' };
      const lines = items.slice(0, 8).map(opportunitySummary);
      const more = total > lines.length ? `\nShowing ${lines.length} of ${total}.` : '';
      return { reply: `${lines.join('\n')}${more}`, navigate: '/opportunities/manage' };
    },
  },
  {
    id: 'create_opportunity',
    roles: [ADM],
    description: 'Create a paid or volunteer (unpaid) opportunity',
    match: [['create', 'add', 'new', 'publish'], ['opportunity', 'extracurricular']],
    examples: ['Create a new tutoring opportunity'],
    params: [
      requiredTextParam('title', 'What is the opportunity title?', ['title', 'called', 'named'], 120),
      requiredTextParam('department', 'Which department is offering it?', ['department', 'at'], 120),
      choiceParam({ name: 'category', ask: 'Which category: childcare, tutoring, events, campus or other?', choices: categoryChoices }),
      requiredTextParam('description', 'Describe the opportunity and its duties.', ['description', 'about'], 2000),
      commitmentParam,
      dateParam('startDate', 'What is the start date?', ['start date', 'starting', 'from']),
      dateParam('endDate', 'What is the end date?', ['end date', 'ending', 'until', 'to']),
      payParam,
      placesParam,
    ],
    confirm: (params, labels) => `Create "${params.title}" in ${params.department} as ${labels.category}, from ${labels.startDate} to ${labels.endDate}, ${params.pay === 0 ? 'as unpaid volunteering' : `paying ${labels.pay}`}. Places: ${labels.places}; commitment: ${labels.commitment}.`,
    run: async (params) => {
      await opportunityApi.create({
        title: params.title,
        department: params.department,
        category: params.category,
        description: params.description,
        commitment: params.commitment,
        startDate: params.startDate,
        endDate: params.endDate,
        type: typeForPay(params.pay),
        pay: params.pay,
        places: params.places,
      });
      return { reply: `"${params.title}" was created.`, navigate: '/opportunities/manage' };
    },
  },
  {
    id: 'edit_opportunity',
    roles: [ADM],
    description: 'Edit an opportunity field or change its open/closed status',
    match: [['edit', 'update', 'change', 'close', 'reopen'], ['opportunity', 'opportunities', 'capacity', 'dates', 'pay']],
    examples: ['Change the pay for the Nursery Tutor opportunity to 3000 EGP'],
    params: [
      opportunityParam({ ask: 'Which opportunity should I update?', source: 'all', notEndedOnly: true }),
      choiceParam({ name: 'field', ask: 'What should change: title, department, category, description, commitment, start date, end date, pay, places or status?', choices: editFields }),
      fieldValueParam(),
    ],
    confirm: ({ opportunity }, labels) => `Change the ${labels.field} of "${opportunity.title}" to ${labels.value}?`,
    run: async ({ opportunity, field, value }) => {
      const payload = {
        title: opportunity.title,
        department: opportunity.department,
        category: opportunity.category,
        description: opportunity.description,
        commitment: opportunity.commitment || '',
        startDate: asDateOnly(opportunity.startDate),
        endDate: asDateOnly(opportunity.endDate),
        type: opportunity.type || 'paid',
        pay: opportunity.pay,
        places: opportunity.places ?? null,
        status: opportunity.status,
        [field]: value,
      };
      // Changing the pay also decides the type: 0 is volunteering, any amount is paid work.
      if (field === 'pay') payload.type = typeForPay(value);
      await opportunityApi.update(opportunity._id, payload);
      return { reply: `"${opportunity.title}" was updated.`, navigate: '/opportunities/manage' };
    },
  },
  {
    id: 'read_opportunity_signups',
    roles: [ADM],
    description: 'View students signed up for an opportunity',
    match: [['show', 'list', 'see', 'who'], ['sign-ups', 'signups', 'signed up', 'students'], ['opportunity']],
    examples: ['Show the students signed up for the Nursery Tutor opportunity'],
    params: [opportunityParam({ ask: 'Which opportunity sign-ups should I show?', source: 'all' })],
    confirm: null,
    run: async ({ opportunity }) => {
      const { items = [], total = items.length } = await opportunityApi.signups(opportunity._id, 1);
      if (!items.length) return { reply: `No students have signed up for ${opportunity.title}.`, navigate: '/opportunities/manage' };
      const lines = items.slice(0, 10).map(signupStudentLabel);
      const more = total > lines.length ? `\nShowing ${lines.length} of ${total}.` : '';
      return { reply: `${plural(total, 'student')} signed up for ${opportunity.title}:\n${lines.join('\n')}${more}`, navigate: '/opportunities/manage' };
    },
  },
  {
    id: 'record_opportunity_completion',
    roles: [ADM],
    description: 'Record whether a student completed an opportunity and issue a certificate when completed',
    match: [['confirm', 'mark', 'record'], ['complete', 'completion', 'completed'], ['opportunity', 'sign-up', 'student']],
    examples: ['Mark Ahmed as completed for the Nursery Tutor opportunity'],
    params: [
      opportunityParam({ ask: 'Which ended opportunity should I record completion for?', source: 'all', endedOnly: true }),
      signupParam({ opportunity: null, ask: 'Which student sign-up should I update?', activeOnly: true }),
      choiceParam({
        name: 'decision',
        ask: 'Did the student complete the opportunity? Say "completed" or "not completed".',
        choices: [
          { value: 'not-completed', label: 'not completed', words: ['not completed', 'incomplete', 'did not complete'] },
          { value: 'completed', label: 'completed', words: ['completed', 'complete', 'certificate'] },
        ],
      }),
    ],
    confirm: ({ opportunity, signUp, decision }) => decision === 'completed'
      ? `Record ${signUp.student?.fullName || 'this student'} as completed for "${opportunity.title}" and issue their certificate?`
      : `Record ${signUp.student?.fullName || 'this student'} as not completed for "${opportunity.title}"?`,
    run: async ({ opportunity, signUp, decision }) => {
      await opportunityApi.decideCompletions(opportunity._id, [signUp._id], decision);
      return {
        reply: decision === 'completed'
          ? `${signUp.student?.fullName || 'The student'} was marked completed and a certificate was issued.`
          : `${signUp.student?.fullName || 'The student'} was marked not completed.`,
        navigate: '/opportunities/manage',
      };
    },
  },
];
