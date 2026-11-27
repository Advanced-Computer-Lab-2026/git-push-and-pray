import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import BrandLogo, { BRAND_NAME } from '../brand/BrandLogo';

export default function PlaceholderPage({ title, description }) {
  const { isAuthenticated } = useAuth();
  return (
    <main className="route-message">
      {isAuthenticated && (
        <Link to="/" aria-label={`${BRAND_NAME} home`}>
          <BrandLogo size="sm" tone="light" />
        </Link>
      )}
      <h1>{title}</h1>
      <p>{description}</p>
      {!isAuthenticated && <Link className="btn-primary" to="/login">Sign in</Link>}
    </main>
  );
}
