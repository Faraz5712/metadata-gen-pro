import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogIn, LogOut, UserRound, Users } from 'lucide-react';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export default function AccountMenu({ onOpenFriendCircle }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [isOpen, setIsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const menuRef = useRef(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return undefined;
    }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setLoading(false);
      setErrorMessage('');
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setErrorMessage(`Account status unavailable: ${error.message}`);
      setSession(data?.session || null);
      setLoading(false);
    }).catch((error) => {
      if (!active) return;
      setErrorMessage(`Account status unavailable: ${error.message}`);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const metadata = session?.user?.user_metadata || {};
  const displayName = typeof metadata.display_name === 'string' && metadata.display_name.trim()
    ? metadata.display_name.trim()
    : 'Friend';
  const username = typeof metadata.username === 'string' && metadata.username.trim()
    ? metadata.username.trim()
    : 'Account';
  const initial = displayName.slice(0, 1).toUpperCase();

  function openFriendCircle() {
    setIsOpen(false);
    onOpenFriendCircle();
  }

  async function signOut() {
    if (!supabase) return;
    setErrorMessage('');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setErrorMessage(`Could not sign out: ${error.message}`);
        return;
      }
      setIsOpen(false);
    } catch (error) {
      setErrorMessage(`Could not sign out: ${error.message}`);
    }
  }

  return (
    <div className="account-menu-root" ref={menuRef}>
      <button
        type="button"
        className={`account-menu-trigger ${session ? 'signed-in' : ''}`}
        onClick={() => session ? setIsOpen((open) => !open) : openFriendCircle()}
        aria-label={session ? `Account menu for ${displayName}` : 'Open Friend Circle sign in'}
        aria-haspopup={session ? 'menu' : undefined}
        aria-expanded={session ? isOpen : undefined}
      >
        <span className="account-menu-avatar">{session ? initial : <UserRound size={18} />}</span>
        <span className="account-menu-trigger-copy">
          <strong>{loading ? 'Checking…' : session ? displayName : isSupabaseConfigured ? 'Sign in' : 'Account setup'}</strong>
          <small>{session ? `@${username}` : 'Friend Circle'}</small>
        </span>
        {session && <ChevronDown size={15} className={`account-menu-chevron ${isOpen ? 'open' : ''}`} />}
        {!session && !loading && <LogIn size={16} className="account-menu-login-icon" />}
      </button>

      {isOpen && session && (
        <div className="account-menu-dropdown" role="menu">
          <div className="account-menu-identity">
            <span className="account-menu-avatar large">{initial}</span>
            <span>
              <strong>{displayName}</strong>
              <small>@{username}</small>
            </span>
          </div>
          {errorMessage && <div className="account-menu-error" role="alert">{errorMessage}</div>}
          <button type="button" role="menuitem" onClick={openFriendCircle}>
            <Users size={16} /> Open Friend Circle
          </button>
          <button type="button" role="menuitem" className="account-menu-signout" onClick={signOut}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
      {!isOpen && errorMessage && <span className="sr-only" role="status">{errorMessage}</span>}
    </div>
  );
}
