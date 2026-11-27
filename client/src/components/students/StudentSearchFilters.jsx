import { Children, useRef, useState } from 'react';
import SearchField from '../common/SearchField';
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
