import { useId } from 'react';

// Label + control + hint/error wired together with aria. Pass `as="select"` or `as="textarea"` as needed.
export default function FormField({ label, hint, error, as = 'input', id, children, className = '', ...rest }) {
  const Control = as;
  const autoId = useId();
  const fieldId = id || autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  return (
    <div className="form-group">
      <label htmlFor={fieldId}>
        {label}
        {rest.required && <span aria-hidden="true"> *</span>}
      </label>
      <Control
        id={fieldId}
        className={`form-control ${className}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        {...rest}
      >
        {children}
      </Control>
      {hint && !error && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
