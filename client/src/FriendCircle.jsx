import { useEffect, useState } from 'react';
import {
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import FriendNetwork from './FriendNetwork.jsx';
import { isSupabaseConfigured, supabase } from './supabaseClient.js';

export default function FriendCircle() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthLoading(false);
      setAuthError('');
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      setSession(data?.session || null);
      setAuthLoading(false);
    }).catch((error) => {
      if (!active) return;
      setAuthError(`Could not check your login: ${error.message}`);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user?.id) {
      setProfile(null);
      setProfileLoading(false);
      return undefined;
    }

    let active = true;
    setProfileLoading(true);
    supabase
      .from('profiles')
      .select('id, username, display_name')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setAuthError(`Could not load your profile: ${error.message}`);
        setProfile(data || null);
        setProfileLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        setAuthError(`Could not load your profile: ${error.message}`);
        setProfile(null);
        setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  async function signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setAuthError(`Could not sign out: ${error.message}`);
    } catch (error) {
      setAuthError(`Could not sign out: ${error.message}`);
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <section className="friend-auth-page glass-panel">
        <ShieldAlert size={28} />
        <h1>Set up Friend Circle login</h1>
        <p>Add your Supabase project URL and publishable/anon key to the root <code>.env</code>, then run the SQL in <code>supabase/schema.sql</code>.</p>
        <p>Use your own Gmail to create the Supabase account. Never share your Gmail password or a Supabase secret key.</p>
        <code>VITE_SUPABASE_URL<br />VITE_SUPABASE_ANON_KEY</code>
      </section>
    );
  }

  if (authLoading || profileLoading) {
    return <section className="friend-auth-page glass-panel" role="status">Checking your account…</section>;
  }

  if (!session) {
    return <FriendCircleAuth client={supabase} initialError={authError} />;
  }

  if (!profile) {
    return (
      <section className="friend-auth-page glass-panel" role="alert">
        <ShieldAlert size={28} />
        <h1>Profile setup needs attention</h1>
        <p>{authError || 'Your account is signed in, but its profile row was not found.'}</p>
        <p>Apply <code>supabase/schema.sql</code> in the Supabase SQL Editor, then sign out and sign in again.</p>
        <button className="btn btn-secondary" onClick={signOut}><LogOut size={15} /> Sign out</button>
      </section>
    );
  }

  return <FriendCircleWorkspace profile={profile} onSignOut={signOut} accountError={authError} />;
}

function FriendCircleAuth({ client, initialError }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [message, setMessage] = useState(initialError);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const normalizedUsername = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,24}$/.test(normalizedUsername)) {
          throw new Error('Username must be 3–24 characters: lowercase letters, numbers, or underscore.');
        }
        const cleanDisplayName = displayName.trim();
        if (cleanDisplayName.length < 1 || cleanDisplayName.length > 60) {
          throw new Error('Display name must be between 1 and 60 characters.');
        }
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { username: normalizedUsername, display_name: cleanDisplayName },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage('Account created. Check your email to confirm the address, then sign in.');
        }
      } else {
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="friend-auth-page glass-panel">
      <div className="friend-auth-icon"><Users size={24} /></div>
      <span className="friend-circle-kicker">FRIEND CIRCLE ACCOUNT</span>
      <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
      <p>Use a unique username so your friends can tell you apart.</p>
      <form className="friend-auth-form" onSubmit={submit}>
        {mode === 'signup' && (
          <>
            <label htmlFor="friend-display-name">Your name</label>
            <input id="friend-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} required />
            <label htmlFor="friend-username">Unique username</label>
            <input
              id="friend-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              minLength={3}
              maxLength={24}
              pattern="[A-Za-z0-9_]{3,24}"
              autoCapitalize="none"
              autoComplete="username"
              required
            />
          </>
        )}
        <label htmlFor="friend-email">Email</label>
        <input id="friend-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
        <label htmlFor="friend-password">Password</label>
        <input
          id="friend-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          required
        />
        {message && <div className="friend-auth-message" role="status">{message}</div>}
        <button className="btn btn-primary friend-auth-submit" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <button
        className="friend-auth-switch"
        onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMessage(''); }}
      >
        {mode === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
      </button>
      <small>Email is used for login. Friends see your display name and username, not your email.</small>
    </section>
  );
}

function FriendCircleWorkspace({ profile, onSignOut, accountError }) {
  return (
    <section className="friend-circle-page">
      <header className="friend-circle-heading glass-panel">
        <div>
          <div className="friend-circle-kicker"><Users size={15} /> FRIEND CIRCLE</div>
          <h1>Your people, in one place</h1>
          <p>Find friends, chat, share files, and start a private, view-only support session.</p>
        </div>
        <div className="friend-heading-actions">
          <div className="friend-signed-in-user">
            <span className="friend-avatar">{profile.display_name.slice(0, 1).toUpperCase()}</span>
            <span><strong>{profile.display_name}</strong><small>@{profile.username}</small></span>
          </div>
          <button type="button" className="btn btn-secondary friend-signout-button" onClick={onSignOut}>
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </header>

      {accountError && <div className="friend-storage-warning" role="alert">{accountError}</div>}

      <div className="friend-safety-note" role="note">
        <ShieldCheck size={18} />
        <p>
          <strong>Your profile is verified at sign-in.</strong> Friend requests, messages, and shared files use your Supabase project.
          Remote support shares video only after the host chooses a screen; remote input and unattended access are not available.
        </p>
      </div>

      <FriendNetwork profile={profile} />
    </section>
  );
}
