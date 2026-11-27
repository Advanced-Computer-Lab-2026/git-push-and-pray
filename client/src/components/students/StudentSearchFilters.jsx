import { Children, useRef, useState } from 'react';
import './StudentSearchFilters.css';

export default function StudentSearchFilters({ id, value, onChange, onReset, activeCount, balanced, children }) {
  const input = useRef(null);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const filterChildren = Children.toArray(children);
  const primaryFilters = filterChildren.slice(0, 4);
  const secondaryFilters = filterChildren.slice(4);

  return (
    <section className="student-search-filters" aria-label="Search and filter students">
      <div className="advisee-search-row">
        <div className="advisee-field">
          <label htmlFor={id}>Search students</label>
          <div className="advisee-search">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" strokeLinecap="round" />
            </svg>
            <input ref={input} id={id} className="advisee-search-input" type="search"
              placeholder="Name, student ID or email" value={value} onChange={event => onChange(event.target.value)} />
            {value && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => {
              input.current?.focus();
              onChange('');
            }}>&times;</button>}
          </div>
        </div>
        {(activeCount > 0 || value) && (
          <button type="button" className="page-nav-control filter-reset" onClick={() => {
            input.current?.focus();
            onReset();
          }}>Clear all{activeCount > 0 && ` (${activeCount})`}</button>
        )}
      </div>
      <div className={`advisee-filter-grid${balanced ? ' is-balanced' : ''}`}>
        {primaryFilters}
      </div>
      {secondaryFilters.length > 0 && (
        <div className="student-more-filters">
          <button
            type="button"
            className="student-more-filters-toggle"
            aria-expanded={moreFiltersOpen}
            onClick={() => setMoreFiltersOpen((open) => !open)}
          >
            {moreFiltersOpen ? 'Less filters' : 'More filters'}
          </button>
          {moreFiltersOpen && (
            <div className={`advisee-filter-grid student-secondary-filter-grid${balanced ? ' is-balanced' : ''}`}>
              {secondaryFilters}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
