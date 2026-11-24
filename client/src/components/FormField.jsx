// Labelled form controls with inline error messages (shared by all forms).
function Message({ id, error, hint }) {
  if (error) return <p id={`${id}-error`} className="mt-1.5 text-xs text-danger-fg">{error}</p>;
  return hint ? <p className="mt-1.5 text-xs text-mist-500">{hint}</p> : null;
}

export default function FormField({ label, name, error, hint, ...inputProps }) {
  const id = `field-${name}`;
  return (
    <div>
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
