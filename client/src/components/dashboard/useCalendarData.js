import { useEffect, useState } from 'react';
import { ROLES } from '../../constants/roles';
import apiClient from '../../services/apiClient';
import { termService } from '../../services/termService';
import { getMyWeeklySchedule } from '../../services/weeklyScheduleService';

export default function useCalendarData(role) {
  const [data, setData] = useState({ terms: [], loading: true, errors: [] });
  useEffect(() => {
    let active = true;
    let version = 0;
    const student = [ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT].includes(role);
    async function refresh() {
      if (document.hidden) return;
      const request = ++version;
      const [terms, schedule, summary] = await Promise.allSettled([
        termService.getTerms(),
        student ? getMyWeeklySchedule() : null,
        student ? null : apiClient.get('/reminders/advising-deadline'),
      ]);
      if (!active || request !== version) return;
      const errors = [];
      if (terms.status === 'rejected') errors.push('term dates');
      if (schedule.status === 'rejected') errors.push('classes');
      if (summary.status === 'rejected') errors.push('advising counts');
      setData({
        terms: terms.value?.data || [], schedule: schedule.value?.schedule,
        summary: summary.value?.data?.data, loading: false, errors,
      });
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [role]);
  const scheduleTerm = data.terms.find(term => term.season === data.schedule?.term?.season &&
    term.academicYear === data.schedule?.term?.academicYear);
  return { ...data, scheduleTerm };
}

