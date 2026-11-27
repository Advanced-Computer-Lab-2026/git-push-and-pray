import { useEffect, useId, useState } from 'react';

const resultLimit = 40;

export function matchesPerson(option, query) {
  return option.searchText.includes(query.trim().toLocaleLowerCase());
}

export function advisorOption(person) {
  return {
    id: person._id || person.email,
    label: person.fullName || person.email,
    detail: person.email,
    searchText: [person.fullName, person.email].filter(Boolean).join(' ').toLocaleLowerCase(),
  };
}

export default function PersonPicker({ id, inputRef, label, placeholder, options, selected, onSelect, onQueryChange,
  inputValue, disabled, loading, hideEmpty, invalid, describedBy }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const value = selected?.label ?? inputValue;
  const term = selected ? '' : value;
  const matches = open ? options.filter(option => matchesPerson(option, term)) : [];
  const results = matches.slice(0, resultLimit);
  const expanded = open && !disabled && (!hideEmpty || results.length > 0);
  const active = expanded && results[activeIndex];

  useEffect(() => {
    if (active) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, activeIndex, listId]);

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  function select(option) {
    onSelect(option);
    close();
  }

  function edit(value) {
    onQueryChange(value);
    setOpen(true);
    setActiveIndex(-1);
  }

  function keyDown(event) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!open) {
        setActiveIndex(event.key === 'ArrowDown' ? 0 : -1);
      } else if (results.length) {
        const nextIndex = event.key === 'ArrowDown' ? activeIndex + 1 : activeIndex < 0 ? results.length - 1 : activeIndex - 1;
        setActiveIndex(Math.min(results.length - 1, Math.max(0, nextIndex)));
      }
    }
    if (event.key === 'Enter' && expanded) {
      event.preventDefault();
      const choice = active || (results.length === 1 && results[0]);
      if (choice) select(choice);
    }
  }

  return (
    <div className="am-field am-picker">
      <label htmlFor={id}>{label}</label>
      <div className="am-picker-anchor">
        <input id={id} ref={inputRef} type="text" role="combobox" aria-autocomplete="list" aria-expanded={expanded}
          aria-controls={listId} aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
          aria-invalid={invalid} aria-describedby={describedBy} value={value} placeholder={placeholder}
          autoComplete="off" spellCheck={false} disabled={disabled} onKeyDown={keyDown}
          onFocus={event => { setOpen(true); if (selected) event.currentTarget.select(); }}
          onClick={() => setOpen(true)} onBlur={close}
          onChange={event => edit(event.target.value)} />
        <span className="am-picker-chevron" aria-hidden="true" />
        <div className="am-picker-popup" hidden={!expanded}>
          <ul id={listId} role="listbox" aria-label={label} className="am-picker-results">
            {results.map((option, index) => (
              <li id={`${listId}-${index}`} role="option" key={option.id}
                aria-selected={index === activeIndex || (activeIndex < 0 && option.id === selected?.id)}
                className="am-picker-option" onMouseDown={event => event.preventDefault()} onClick={() => select(option)}>
                <strong>{option.label}</strong>
                {option.detail && <span>{option.detail}</span>}
              </li>
            ))}
          </ul>
          {results.length === 0 && <p role="status" className="am-picker-note">{loading ? 'Loading matches…' : 'No matches found.'}</p>}
          {matches.length > resultLimit && <p className="am-picker-note">Type to narrow results. Showing {resultLimit} of {matches.length}.</p>}
        </div>
      </div>
    </div>
  );
}
