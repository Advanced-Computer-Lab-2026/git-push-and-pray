import { getNavigationLinks } from '../../layout/navigation';
import { ADMIN_ACTIONS } from './actions/admin';
import { BUILDER_ACTIONS } from './actions/builders';
import { DIRECTORY_ACTIONS } from './actions/directory';
import { GENERAL_ACTIONS } from './actions/general';
import { INSIGHT_ACTIONS } from './actions/insights';
import { OPPORTUNITY_ACTIONS } from './actions/opportunities';
import { PEER_TUTOR_ACTIONS } from './actions/peerTutor';
import { STAFF_ACTIONS } from './actions/staff';
import { STUDENT_ACTIONS } from './actions/students';

/*
  "Do it for me" actions. Every action runs through the same service functions the pages use,
  with the signed-in user's own session, so the server's role and ownership checks still apply.
  The action shape is described in ./actions/helpers.js.
*/
export const ACTIONS = [
  ...GENERAL_ACTIONS,
  ...STUDENT_ACTIONS,
  ...PEER_TUTOR_ACTIONS,
  ...OPPORTUNITY_ACTIONS,
  ...STAFF_ACTIONS,
  ...INSIGHT_ACTIONS,
  ...ADMIN_ACTIONS,
  ...BUILDER_ACTIONS,
  ...DIRECTORY_ACTIONS,
];

const EXTRA_PAGES = [
  { to: '/notifications', label: 'Notifications', keywords: ['inbox'] },
  { to: '/profile', label: 'Profile', keywords: ['account', 'settings', 'calendar'] },
];

/** The actions and pages available to one role. */
export function catalogFor(role) {
  const actions = ACTIONS.filter((action) => action.roles.includes(role));
  const pages = [...getNavigationLinks(role), ...EXTRA_PAGES].map((link) => ({
    to: link.to,
    label: link.label,
    keywords: link.keywords || [],
  }));
  return { actions, pages };
}
