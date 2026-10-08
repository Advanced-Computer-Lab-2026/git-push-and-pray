import { Navigate, Outlet } from 'react-router-dom';
import { ROLES } from '../constants/roles';

export default function RoleRoute() {
  const session = localStorage.getItem('guc-session');
  const user = session ? JSON.parse(session)?.user : null;
  const allowedRoles = [ROLES.COORDINATOR, ROLES.ADMINISTRATOR];

  if (!user || !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
