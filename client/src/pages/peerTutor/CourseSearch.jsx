import { useEffect, useState } from 'react';
import SearchField from '../../components/common/SearchField';
import { useDebounced } from './peerTutorHooks';

/**
 * Debounced course search. `search(q)` resolves to { items: [{ _id, code, name }] }.
 * Calls `onSelect(course)` when the student picks a result.
 */
export default function CourseSearch({ id, label, search, onSelect, selectedId }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [error, setError] = useState('');
  const debounced = useDebounced(query.trim());

  useEffect(() => {
    let active = true;
    search(debounced)
      .then((data) => { if (active) { setResults(data.items || []); setError(''); } })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [debounced, search]);

  return (
    <div className="pt-section">
      <SearchField id={id} label={label} value={query} onChange={setQuery} placeholder="Course code or name" />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-row">
        {results.map((course) => (
          <button
            key={course._id}
            type="button"
            className={course._id === selectedId ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
            onClick={() => onSelect(course)}
          >
            {course.code} · {course.name}
          </button>
        ))}
        {results.length === 0 && !error && <p className="pt-muted">No matching courses.</p>}
      </div>
    </div>
  );
}
