// Form controls used by every form (all interfaces): text input, select and textarea,
// each with a label and an inline error or hint message.
function Message({ id, error, hint }) {
  if (error) return <p id={`${id}-error`} className="mt-1.5 text-xs text-danger-fg">{error}</p>;
  return hint ? <p className="sc-field-hint mt-1.5 text-xs text-mist-500">{hint}</p> : null;
}

// Text/number/date input with label and error message; `className` styles the wrapper.
export default function FormField({ label, name, error, hint, className, ...inputProps }) {
  const id = `field-${name}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        id={id}
        name={name}
        className={`input ${error ? 'input-error' : ''}`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...inputProps}
      />
      <Message id={id} error={error} hint={hint} />
    </div>
  );
}

// Drop-down list with label and error message.
export function SelectField({ label, name, error, hint, children, ...props }) {
  const id = `field-${name}`;
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <select id={id} name={name} className={`input ${error ? 'input-error' : ''}`} aria-invalid={Boolean(error)} {...props}>
        {children}
      </select>
      <Message id={id} error={error} hint={hint} />
    </div>
  );
}

// Multi-line text box with label and error message.
export function TextAreaField({ label, name, error, hint, ...props }) {
  const id = `field-${name}`;
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <textarea id={id} name={name} className={`input ${error ? 'input-error' : ''}`} aria-invalid={Boolean(error)} {...props} />
      <Message id={id} error={error} hint={hint} />
    </div>
  );
}
