import { useState } from 'react';

const TYPES = [
  { value: 'all', label: 'All types' },
  { value: 'core', label: 'Core' },
  { value: 'elective', label: 'Elective' },
  { value: 'huma', label: 'Humanities' },
];

// One compact toolbar: search + type chips; the other filters sit behind "More filters" on narrow screens.
export default function CourseFilters({ filters, onFilterChange, onReset }) {
  const [open, setOpen] = useState(false);
  const activeCount = ['courseType', 'major', 'semester', 'season'].filter((key) => filters[key] && filters[key] !== 'all').length;

  return (
    <div className="directory-toolbar">
      <div className="directory-toolbar-main">
        <label className="visually-hidden" htmlFor="course-search">Search courses</label>
        <input
          id="course-search"
          type="search"
          className="search-input"
          placeholder="Search course code, title, or description..."
          value={filters.search || ''}
          onChange={(e) => onFilterChange('search', e.target.value)}
        />
        <button
          type="button"
          className="btn-secondary directory-filter-toggle"
          aria-expanded={open}
          aria-controls="course-more-filters"
          onClick={() => setOpen((value) => !value)}
        >
          More filters{activeCount ? ` (${activeCount})` : ''}
        </button>
        <button type="button" className="btn-ghost" onClick={onReset}>
          Reset
        </button>
      </div>

      <div className="chip-filters" role="group" aria-label="Course type">
        {TYPES.map((type) => (
          <button
            key={type.value}
            type="button"
            className={`filter-chip${(filters.courseType || 'all') === type.value ? ' is-active' : ''}`}
            aria-pressed={(filters.courseType || 'all') === type.value}
            onClick={() => onFilterChange('courseType', type.value)}
          >
            {type.label}
          </button>
        ))}
      </div>

      <div id="course-more-filters" className={`directory-filters${open ? ' is-open' : ''}`}>
        <select
          className="filter-select"
          value={filters.major || 'all'}
          onChange={(e) => onFilterChange('major', e.target.value)}
          aria-label="Filter by major"
        >
          <option value="all">All Majors</option>
          <option value="CS">Computer Science (CS)</option>
          <option value="DMET">DMET</option>
        </select>

        <select
          className="filter-select"
          value={filters.semester || 'all'}
          onChange={(e) => onFilterChange('semester', e.target.value)}
          aria-label="Filter by semester"
        >
          <option value="all">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((sem) => (
            <option key={sem} value={sem}>
              Semester {sem}
            </option>
          ))}
        </select>

        <select
          className="filter-select"
          value={filters.season || 'all'}
          onChange={(e) => onFilterChange('season', e.target.value)}
          aria-label="Filter by offering season"
        >
          <option value="all">All Seasons</option>
          <option value="Winter">Winter</option>
          <option value="Spring">Spring</option>
          <option value="Summer">Summer</option>
        </select>
      </div>
    </div>
  );
}
