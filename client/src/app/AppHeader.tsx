import { useState } from 'react';
import { Link } from 'react-router';
import { logOut } from '../lib/session';

export function AppHeader() {
  const [failed, setFailed] = useState(false);

  async function handleLogOut() {
    setFailed(false);
    try {
      await logOut();
    } catch {
      setFailed(true);
    }
  }

  return (
    <header>
      <nav className="row">
        <Link to="/">Todos</Link>
        <Link to="/change-password">Change password</Link>
        <button type="button" onClick={handleLogOut}>
          Log out
        </button>
      </nav>
      {failed && (
        <p role="alert" className="error">
          Could not log out.
        </p>
      )}
    </header>
  );
}
