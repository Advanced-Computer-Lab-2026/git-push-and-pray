import mongoose from 'mongoose';
import { ROLES } from '../constants/roles.js';
import { ACTIONS_TO_REACH, BLOCKING_STEPS, WORKFLOW_ACTIONS } from '../constants/workflow.js';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentProfile, { syncStudentSearchProfiles } from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import WorkflowAction from '../models/WorkflowAction.js';
import { AppError } from '../utils/AppError.js';

/**
 * Requirement 6: a student's scheduling workflow status is calculated from the workflow
 * actions completed so far. Nothing writes the status directly; the computed value is only
 * cached on the student profile so the directory can filter on it.
 */

const studentTypeOf = (role) => {
  if (role === ROLES.NORMAL_STUDENT) return 'normal';
  if (role === ROLES.ADVISING_STUDENT) return 'advising';
  return null;
};

const initialStatus = (studentType) => (studentType === 'advising' ? 'Not Started' : null);

// Only the actions of the most recent term in which the student had any workflow activity count.
function actionsOfLatestTerm(actions) {
  if (actions.length === 0) return [];
  const latestTerm = String(actions[actions.length - 1].term ?? '');
  return actions.filter((action) => String(action.term ?? '') === latestTerm);
}

/**
 * Pure calculation of the workflow state from completed actions (oldest first).
 * @param {object} input
 * @param {string} input.role - the student's role
 * @param {Array<{action: string, occurredAt: Date, term?: any}>} input.actions
 * @param {object} [input.term] - the academic term of the latest actions (for the swap deadline)
 * @param {Date} [input.now]
 */
export function computeWorkflowState({ role, actions = [], term = null, now = new Date() }) {
  const studentType = studentTypeOf(role);
  if (!studentType) return { workflowStatus: null, blockingStep: null, workflowUpdatedAt: null };

  let workflowStatus = initialStatus(studentType);
  let workflowUpdatedAt = null;
  for (const entry of actionsOfLatestTerm(actions)) {
    const definition = WORKFLOW_ACTIONS[entry.action];
    if (!definition || definition.studentType !== studentType) continue;
    workflowStatus = definition.status;
    workflowUpdatedAt = entry.occurredAt;
  }

  // An open swap request expires once the term's whole-schedule-swap deadline has passed (Req 16).
  const swapDeadline = term?.dates?.normalSwapDeadline ? new Date(term.dates.normalSwapDeadline) : null;
  if (workflowStatus === 'Swap Request Open' && swapDeadline && now > swapDeadline) {
    workflowStatus = 'Swap Expired';
    workflowUpdatedAt = swapDeadline;
  }

  return {
    workflowStatus,
    blockingStep: BLOCKING_STEPS[studentType][workflowStatus] ?? null,
    workflowUpdatedAt,
  };
}

/** Recalculates and stores the workflow state of the given student profiles. */
export async function refreshWorkflowStatus(profileIds, { syncSearch = true } = {}) {
  const ids = [...new Set((profileIds || []).map(String))].filter((id) => mongoose.isValidObjectId(id));
  if (ids.length === 0) return;

  const [profiles, actions] = await Promise.all([
    StudentProfile.find({ _id: { $in: ids } }).select('user').populate('user', 'role').lean(),
    WorkflowAction.find({ studentProfile: { $in: ids } }).sort({ occurredAt: 1, _id: 1 }).lean(),
  ]);

  const actionsByProfile = new Map();
  for (const action of actions) {
    const key = String(action.studentProfile);
    if (!actionsByProfile.has(key)) actionsByProfile.set(key, []);
    actionsByProfile.get(key).push(action);
  }

  const termIds = [...new Set(
    [...actionsByProfile.values()].map((list) => list[list.length - 1].term).filter(Boolean).map(String),
  )];
  const terms = termIds.length ? await AcademicTerm.find({ _id: { $in: termIds } }).lean() : [];
  const termById = new Map(terms.map((term) => [String(term._id), term]));

  const operations = profiles.map((profile) => {
    const profileActions = actionsByProfile.get(String(profile._id)) || [];
    const latestTerm = profileActions.length ? profileActions[profileActions.length - 1].term : null;
    const state = computeWorkflowState({
      role: profile.user?.role,
      actions: profileActions,
      term: latestTerm ? termById.get(String(latestTerm)) : null,
    });
    const update = {
      workflowStatus: state.workflowStatus,
      blockingStep: state.blockingStep,
      scheduleStatus: state.workflowStatus || 'Not Started',
    };
    if (state.workflowUpdatedAt) update.workflowUpdatedAt = state.workflowUpdatedAt;
    return { updateOne: { filter: { _id: profile._id }, update: { $set: update } } };
  });

  if (operations.length) await StudentProfile.bulkWrite(operations);
  if (syncSearch) await syncStudentSearchProfiles(await StudentProfile.find({ _id: { $in: ids } }).lean());
}

export async function refreshAllWorkflowStatuses(options) {
  const ids = await StudentProfile.distinct('_id');
  await refreshWorkflowStatus(ids, options);
}

/**
 * Records one completed workflow action and refreshes the student's status.
 * Rejects actions that do not fit the student type or the current status.
 */
export async function recordWorkflowAction(profileId, action, { term = null, actor = null, occurredAt = new Date() } = {}) {
  const definition = WORKFLOW_ACTIONS[action];
  if (!definition) throw new AppError(`Unknown workflow action: ${action}.`, 400);

  const profile = await StudentProfile.findById(profileId).select('user').populate('user', 'role').lean();
  if (!profile) throw new AppError('Student profile not found.', 404);

  const studentType = studentTypeOf(profile.user?.role);
  if (studentType !== definition.studentType) {
    throw new AppError(`This workflow action does not apply to ${studentType || 'this'} students.`, 400);
  }

  const previous = await WorkflowAction.find({ studentProfile: profileId }).sort({ occurredAt: 1, _id: 1 }).lean();
  const termOfAction = term ? String(term) : '';
  const sameTerm = previous.filter((entry) => String(entry.term ?? '') === termOfAction);
  const { workflowStatus } = computeWorkflowState({ role: profile.user.role, actions: sameTerm });
  if (!definition.from.includes('*') && !definition.from.includes(workflowStatus)) {
    throw new AppError(`Cannot apply "${action}" while the workflow status is ${workflowStatus || 'unset'}.`, 409);
  }

  const created = await WorkflowAction.create({ studentProfile: profileId, term, action, actor, occurredAt });
  await refreshWorkflowStatus([profileId]);
  return created;
}

/**
 * One-time migration: statuses that were stored before Requirement 6 are rebuilt as the
 * actions that lead to them, so existing data keeps its status once it is calculated.
 * Normal students with a processed schedule but no actions get "schedule_assigned".
 */
export async function backfillWorkflowActions() {
  const profilesWithActions = new Set((await WorkflowAction.distinct('studentProfile')).map(String));
  const scheduledProfiles = new Set(
    (await StudentSchedule.distinct('studentProfile', { status: 'Processed' })).map(String),
  );
  const profiles = await StudentProfile.find({})
    .select('user workflowStatus workflowUpdatedAt updatedAt')
    .populate('user', 'role')
    .lean();

  const documents = [];
  for (const profile of profiles) {
    if (profilesWithActions.has(String(profile._id))) continue;
    const studentType = studentTypeOf(profile.user?.role);
    if (!studentType) continue;

    let path = ACTIONS_TO_REACH[studentType][profile.workflowStatus];
    if (!path && studentType === 'normal' && scheduledProfiles.has(String(profile._id))) {
      path = ACTIONS_TO_REACH.normal['Schedule Assigned'];
    }
    if (!path?.length) continue;

    const finishedAt = new Date(profile.workflowUpdatedAt || profile.updatedAt || Date.now()).getTime();
    path.forEach((action, index) => {
      documents.push({
        studentProfile: profile._id,
        action,
        source: 'migration',
        occurredAt: new Date(finishedAt - (path.length - 1 - index) * 1000),
      });
    });
  }

  if (documents.length) await WorkflowAction.insertMany(documents);
  return documents.length;
}

/**
 * For seed scripts, which write demo statuses directly: replaces the given students' actions
 * with the actions that lead to their stored status, then recalculates every status.
 */
export async function rebuildWorkflowFromStoredStatus(profileIds = []) {
  if (profileIds.length) await WorkflowAction.deleteMany({ studentProfile: { $in: profileIds } });
  await backfillWorkflowActions();
  await refreshAllWorkflowStatuses();
}
