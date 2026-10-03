import { Navigate, Outlet } from 'react-router-dom';

export default function ProtectedRoute() {
  // Replace this development bypass with auth-context state in the authentication feature.
  const isAuthenticated = true;
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
}
