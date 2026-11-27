import { useState } from 'react';
import { Link } from 'react-router-dom';
import ExtraHoursPagination from '../components/common/ExtraHoursPagination';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
import SearchField from '../components/common/SearchField';
import './AdvisorManagement.css';

const tasks = [
  { id: 'add', label: 'Add', path: '/advisors' },
  { id: 'remove', label: 'Remove', path: '/remove-advisor' },
  { id: 'assign', label: 'Assign', path: '/assign-advisor' },
];

const pageSize = 8;

export function AdvisorWorkspace({ task, children }) {
  return (
    <section className="page advisor-management">
      <PageHero title="Advisor management" iconPath="/advisors" actions={(
        <nav aria-label="Advisor management" className="am-nav">
          {tasks.map(({ id, label, path }) => (
            <Link key={id} to={path} aria-current={task === id ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
      )} />
      {children}
    </section>
  );
}

export function Directory({ title, entries, searchLabel, placeholder, matches, externalQuery, statusFilter, loading, error, onRefresh, refreshDisabled, children }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const term = (externalQuery ?? query).trim().toLocaleLowerCase();
  const filtered = entries.filter(entry => matches(entry, term));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);

  return (
    <section className="am-surface am-directory" aria-labelledby="am-directory-title" aria-busy={loading}>
      <div className="am-directory-toolbar">
        <div className="am-directory-heading">
          <h2 id="am-directory-title">{title}</h2>
          {(!loading && !error || entries.length > 0) && <span className="am-count">{entries.length}</span>}
        </div>
        <div className="am-directory-controls">
          {searchLabel && (
            <SearchField id="advisor-directory-search" label={searchLabel} placeholder={placeholder} value={query} compact
              onChange={value => { setQuery(value); setPage(1); }} />
          )}
          {statusFilter && (
            <select className="am-status-filter filter-select" aria-label="Assignment status" value={statusFilter.value}
              onChange={event => { statusFilter.onChange(event.target.value); setPage(1); }}>
              {statusFilter.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
          <button type="button" className="am-button" disabled={loading || refreshDisabled} onClick={onRefresh}>Refresh</button>
        </div>
      </div>

      {error && (
        <div className="am-notice am-error">
          <p role="alert">{error}</p>
          <button type="button" className="am-button" onClick={onRefresh} disabled={loading || refreshDisabled}>Retry</button>
        </div>
      )}
      {visible.length > 0 ? children(visible) : (
        loading ? <div className="am-empty"><LoadingState as="p" compact label={'Loading ' + title.toLowerCase()} /></div>
          : !error && <p className="am-empty">{term || (statusFilter && statusFilter.value !== 'all')
            ? 'No matches for this search.' : 'No ' + title.toLowerCase() + ' to show.'}</p>
      )}
      {visible.length > 0 && (
        <footer className="am-directory-footer">
          <p role="status">{start + 1}–{start + visible.length} of {filtered.length}</p>
          {totalPages > 1 && <ExtraHoursPagination page={current} totalPages={totalPages} onPageChange={setPage} />}
        </footer>
      )}
    </section>
  );
}
