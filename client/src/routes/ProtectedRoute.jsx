import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingState from '../components/common/LoadingState';

/**
 * Requirement 3: Protected Route Authorization Guard
 * 
 * Educational note:
 * - Guards private application routes against unauthenticated access.
 * - Inspects the reactive 'isAuthenticated' status managed by AuthContext.
 * - If unauthenticated, uses '<Navigate to="/login" replace />' to replace the browser's
 *   history record. This ensures that hitting the browser back button or typing a direct
 *   URL immediately mandates fresh authentication without displaying private information.
 */
export default function ProtectedRoute() {
  const { isAuthenticated, loading, authError } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingState className="site-loading-screen" label={authError || "Authenticating session"} />;
  }

  return isAuthenticated ? (
    <Outlet />
  ) : (
    <Navigate to="/login" state={{ from: location }} replace />
  );
}
