import { useRef } from 'react';
import SearchField from '../common/SearchField';
import './StudentSearchFilters.css';

export default function StudentSearchFilters({ id, value, onChange, onReset, activeCount, balanced, children }) {
  const input = useRef(null);

  return (
    <section className="student-search-filters" aria-label="Search and filter students">
      <div className="advisee-search-row">
        <SearchField id={id} label="Search students" value={value} onChange={onChange}
          placeholder="Name, student ID or email" inputRef={input} />
        {(activeCount > 0 || value) && (
          <button type="button" className="page-nav-control filter-reset" onClick={() => {
            input.current?.focus();
            onReset();
          }}>Clear all{activeCount > 0 && ` (${activeCount})`}</button>
        )}
      </div>
      <div className={`advisee-filter-grid${balanced ? ' is-balanced' : ''}`}>
        {children}
      </div>
    </section>
  );
}
