import { useState, type InputHTMLAttributes } from 'react';

interface CommaListInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: string[];
  onChange: (items: string[]) => void;
}

function parseList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Edits a list as comma-separated text. Keeps exactly what was typed, because rebuilding
 * the text from the list on each keystroke would erase trailing commas and spaces.
 */
export function CommaListInput({ value, onChange, ...inputProps }: CommaListInputProps) {
  const joined = value.join(', ');
  const [typed, setTyped] = useState(joined);
  // If the list was changed from outside, what was typed no longer applies.
  const text = parseList(typed).join(', ') === joined ? typed : joined;

  return (
    <input
      {...inputProps}
      type="text"
      value={text}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(parseList(e.target.value));
      }}
    />
  );
}
