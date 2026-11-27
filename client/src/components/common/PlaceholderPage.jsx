import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function PlaceholderPage({ title, description }) {
  const { isAuthenticated } = useAuth();
  return (
    <main className="route-message">
      {isAuthenticated && <Link className="page-back-link" to="/dashboard">← Back to dashboard</Link>}
      <h1>{title}</h1>
      <p>{description}</p>
      {!isAuthenticated && <Link className="btn-primary" to="/login">Sign in</Link>}
    </main>
  );
}
