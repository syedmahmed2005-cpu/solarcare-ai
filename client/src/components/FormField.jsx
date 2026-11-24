// Labelled input with an inline error message.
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
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-danger-fg">{error}</p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-mist-500">{hint}</p>
      )}
    </div>
  );
}
