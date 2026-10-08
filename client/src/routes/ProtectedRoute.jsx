import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute() {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  // Show sleek loading state while checking session token validity
  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#080616',
          color: '#90CAF9',
          fontFamily: 'sans-serif',
          fontSize: '15px',
        }}
      >
        Authenticating session...
      </div>
    );
  }

  // Redirect unauthenticated visitors to /login replacing history
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" state={{ from: location }} replace />;
}
