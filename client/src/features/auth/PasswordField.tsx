import { useId, useState } from 'react';

interface Props {
  label: string;
  name: string;
  isNew?: boolean;
}

export function PasswordField({ label, name, isNew = false }: Props) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 12 : undefined}
          aria-describedby={isNew ? `${id}-hint` : undefined}
          required
        />
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          Show
        </button>
      </div>
      {isNew && (
        <small id={`${id}-hint`}>
          12 to 128 characters. A few unrelated words work well.
        </small>
      )}
    </div>
  );
}
