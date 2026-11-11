import { Link } from 'react-router-dom';
import Button from './Button';

const PAGES = {
  401: { code: '401', title: 'Please sign in', text: 'Your session has ended or you are not signed in.', to: '/login', cta: 'Go to sign in' },
  403: { code: '403', title: 'No access', text: 'You do not have permission to view this page.', to: '/dashboard', cta: 'Back to dashboard' },
  404: { code: '404', title: 'Page not found', text: 'The page you are looking for does not exist or has moved.', to: '/dashboard', cta: 'Back to dashboard' },
  offline: { code: '', title: 'You are offline', text: 'Check your connection and try again.', cta: 'Retry' },
};

// 401 / 403 / 404 / offline pages with one clear next action.
export default function StatusPage({ kind = 404, title, description }) {
  const page = PAGES[kind] || PAGES[404];
  return (
    <main className="status-screen">
      <p className="status-brand" aria-hidden="true">
        <span className="status-brand-guc">GUC</span> Schedule Portal
      </p>
      <section className="status-page">
        {page.code && <p className="status-code" aria-hidden="true">{page.code}</p>}
        <h1>{title || page.title}</h1>
        <p className="status-text">{description || page.text}</p>
        {page.to ? (
          <Link to={page.to} className="btn-primary">{page.cta}</Link>
        ) : (
          <Button onClick={() => window.location.reload()}>{page.cta}</Button>
        )}
      </section>
    </main>
  );
}
