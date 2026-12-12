// Groups the "what can you do" list so related commands sit together.
// Order here is the order the groups are shown in.

export const PAGE_CATEGORY = 'Go to a page';
export const OTHER_CATEGORY = 'Other tasks';

const GROUPS = [
  ['Schedule & classes', [
    'my_classes', 'download_schedule', 'add_scheduling_preference', 'sync_calendar',
    'request_slot_change', 'withdraw_slot_change', 'decide_slot_change',
    'submit_swap_request', 'complete_swap_request', 'withdraw_swap_request',
    'check_schedule', 'assign_slot', 'open_auto_builder',
    'create_schedule_group', 'assign_student_to_group', 'edit_schedule_group',
  ]],
  ['Courses, terms & offerings', [
    'create_course', 'edit_course', 'delete_course', 'import_courses',
    'create_term', 'change_term_date', 'delete_term',
    'open_offering_form', 'create_offering', 'delete_offering', 'duplicate_offerings',
    'edit_offering_slot', 'delete_offering_slot',
    'add_draft_course', 'remove_draft_course', 'select_mandatory_courses',
  ]],
  ['Academic progress & graduation', [
    'my_progress', 'my_advisor', 'assign_advisor',
    'download_transcript', 'download_student_transcript',
    'my_graduation_plan', 'create_graduation_plan', 'edit_graduation_plan', 'decide_graduation_plan',
    'my_exit_exams', 'request_exit_exam', 'decide_exit_exam',
    'request_course_removal', 'decide_removal_request', 'plan_bachelor_project',
  ]],
  ['Extra hours & payments', [
    'extra_hours_status', 'check_extra_hours_eligibility', 'request_extra_hours',
    'withdraw_extra_hours_request', 'decide_extra_hours',
    'pay_extra_hours', 'wallet_balance', 'download_payment_receipt',
  ]],
  ['Peer tutoring', [
    'apply_as_tutor', 'request_tutor', 'tutor_shared_times', 'schedule_tutor_session',
    'confirm_tutor_session', 'message_pairing', 'read_pairing_messages',
    'decide_tutor_applications', 'decide_pairings', 'set_pairing_reward',
    'set_tutor_policy', 'view_tutor_policy', 'tutor_program_results',
    'upload_tutor_material', 'generate_practice_test', 'approve_practice_test',
    'take_practice_test', 'practice_test_report',
  ]],
  ['Opportunities', [
    'list_open_opportunities', 'list_my_opportunity_signups', 'sign_up_for_opportunity',
    'opt_out_of_opportunity', 'download_opportunity_certificate',
    'list_all_opportunities', 'create_opportunity', 'edit_opportunity',
    'read_opportunity_signups', 'record_opportunity_completion',
  ]],
  ['Students & insights', [
    'search_students', 'open_student_details',
    'query_risk_radar', 'read_risk_radar_summary', 'read_capacity_analytics',
    'pending_work_summary', 'send_deadline_reminders',
  ]],
  ['Account & notifications', [
    'read_notifications', 'mark_notifications_read', 'mark_one_notification_read',
    'set_account_status', 'log_out',
  ]],
];

const CATEGORY_BY_ID = new Map(GROUPS.flatMap(([name, ids]) => ids.map((id) => [id, name])));
const ORDER = [...GROUPS.map(([name]) => name), OTHER_CATEGORY, PAGE_CATEGORY];

export const categoryForAction = (id) => CATEGORY_BY_ID.get(id) || OTHER_CATEGORY;

/** Splits a flat command list into ordered `{ category, commands }` groups, dropping empty ones. */
export function groupCommands(commands) {
  const buckets = new Map();
  commands.forEach((command) => {
    const key = command.category || OTHER_CATEGORY;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(command);
  });
  return [...buckets.entries()]
    .sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b))
    .map(([category, items]) => ({ category, commands: items }));
}
