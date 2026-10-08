import { Navigate, Outlet } from 'react-router-dom';

export default function ProtectedRoute() {
  const session = localStorage.getItem('guc-session');
  const hasSession = Boolean(session && JSON.parse(session)?.token);
  return hasSession ? <Outlet /> : <Navigate to="/login" replace />;
}
