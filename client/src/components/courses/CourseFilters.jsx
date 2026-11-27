import SearchField from '../common/SearchField';

export default function CourseFilters({ filters, onFilterChange, onReset }) {
  return (
    <div className="filters-bar catalogue-filters">
      <SearchField id="catalogue-search" label="Search courses"
        placeholder="Course code, title, or description…"
        value={filters.search || ''}
        onChange={(value) => onFilterChange('search', value)}
      />

      <select
        className="filter-select"
        value={filters.courseType || 'all'}
        onChange={(e) => onFilterChange('courseType', e.target.value)}
        aria-label="Filter by course type"
      >
        <option value="all">All Types</option>
        <option value="core">Core</option>
        <option value="elective">Elective</option>
        <option value="huma">Humanities</option>
      </select>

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

      <button
        type="button"
        className="btn-secondary btn-sm"
        onClick={onReset}
        title="Reset all filters"
      >
        Reset
      </button>
    </div>
  );
}
