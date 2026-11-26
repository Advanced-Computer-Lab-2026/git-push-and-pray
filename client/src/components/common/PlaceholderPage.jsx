import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function PlaceholderPage({ title, description }) {
  const { isAuthenticated } = useAuth();
  return (
    <main className="route-message">
      <h1>{title}</h1>
      <p>{description}</p>
      <Link className="btn-primary" to={isAuthenticated ? '/dashboard' : '/login'}>
        {isAuthenticated ? 'Back to dashboard' : 'Sign in'}
      </Link>
    </main>
  );
}
