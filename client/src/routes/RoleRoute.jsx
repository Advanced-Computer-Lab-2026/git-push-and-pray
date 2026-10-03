import { Outlet } from 'react-router-dom';

export default function RoleRoute() {
  // Future RBAC belongs here and reads centralized roles from auth context.
  return <Outlet />;
}
