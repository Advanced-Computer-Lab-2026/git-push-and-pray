import { useRef } from 'react';
import './SearchField.css';

export default function SearchField({ id, label, value, onChange, onClear, placeholder, inputRef, maxLength, compact = false }) {
  const localInput = useRef(null);
  const input = inputRef || localInput;

  return (
    <div className="filter-field">
      <label htmlFor={id} className={compact ? 'filter-label-hidden' : undefined}>{label}</label>
      <div className="filter-search">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" strokeLinecap="round" />
        </svg>
        <input ref={input} id={id} className="filter-search-input" type="search"
          name={id} autoComplete="off" spellCheck={false} maxLength={maxLength}
          placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
        {value && (
          <button type="button" className="filter-search-clear" aria-label="Clear search" onClick={() => {
            input.current?.focus();
            if (onClear) onClear();
            else onChange('');
          }}>&times;</button>
        )}
      </div>
    </div>
  );
}
