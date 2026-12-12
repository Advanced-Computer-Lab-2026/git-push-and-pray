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
  const [loading, setLoading] = useState(true);
  const debounced = useDebounced(query.trim());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    search(debounced)
      .then((data) => { if (active) { setResults(data.items || []); setError(''); } })
      .catch((err) => { if (active) { setError(err.message); setResults([]); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [debounced, search]);

  return (
    <div className="pt-section">
      <SearchField id={id} label={label} value={query} onChange={setQuery} placeholder="Course code or name" />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-course-list">
        {(loading || query.trim() !== debounced) && <p role="status" className="pt-muted">Searching courses...</p>}
        {!loading && query.trim() === debounced && results.map((course) => (
          <button
            key={course._id}
            type="button"
            aria-pressed={course._id === selectedId}
            className="pt-course"
            onClick={() => onSelect(course)}
          >
            <strong>{course.code}</strong><span>{course.name}</span>
          </button>
        ))}
        {!loading && query.trim() === debounced && results.length === 0 && !error && <p className="pt-muted">No matching courses.</p>}
      </div>
    </div>
  );
}
