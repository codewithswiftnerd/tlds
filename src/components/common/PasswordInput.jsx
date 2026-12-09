import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Password field with an eye button that shows or hides what was typed. */
export default function PasswordInput(props) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-field">
      <input {...props} type={show ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button
        type="button"
        className="pw-toggle"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        title={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </span>
  );
}
