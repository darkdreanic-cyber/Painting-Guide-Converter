import type { ReactNode } from 'react';

interface FieldProps {
  /** The id of the input inside, so the label points at it. */
  id: string;
  label: string;
  className?: string;
  error?: string;
  children: ReactNode;
}

export function Field({ id, label, className, error, children }: FieldProps) {
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-slate-700 mb-1"
      >
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
