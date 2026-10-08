import { useNavigate } from 'react-router-dom';

// In-app "go back" so users never depend on the browser's back button
export default function BackButton({ label = 'Back' }) {
  const navigate = useNavigate();
  return (
    <button type="button" className="btn btn--ghost no-print" onClick={() => navigate(-1)}>
      ← {label}
    </button>
  );
}
