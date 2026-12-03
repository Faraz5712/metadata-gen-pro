import React, { useEffect, useRef, useState } from 'react';

export default function GoogleSignIn({ clientId, onCredential, error, loading = false }) {
  const buttonRef = useRef(null);
  const [scriptError, setScriptError] = useState('');

  useEffect(() => {
    if (!clientId || !buttonRef.current) return undefined;

    let active = true;
    const renderGoogleButton = () => {
      if (!active || !window.google?.accounts?.id || !buttonRef.current) return;

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) onCredential(response.credential);
        }
      });
      buttonRef.current.replaceChildren();
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'filled_blue',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 280
      });
      setScriptError('');
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
    } else {
      let script = document.getElementById('google-identity-services');
      if (!script) {
        script = document.createElement('script');
        script.id = 'google-identity-services';
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
      }

      script.addEventListener('load', () => {
        script.dataset.loaded = 'true';
        renderGoogleButton();
      }, { once: true });
      script.addEventListener('error', () => {
        if (active) setScriptError('Could not load Google Sign-In. Check your connection and try again.');
      }, { once: true });
      if (script.dataset.loaded === 'true') renderGoogleButton();
      else if (!script.isConnected) document.head.appendChild(script);
    }

    return () => {
      active = false;
    };
  }, [clientId, onCredential]);

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand">
          <img src="/logo-128.png" alt="" />
          <div>
            <div className="auth-title">Welcome to FZ MetaStock</div>
            <div className="auth-subtitle">Sign in or create your account with Google</div>
          </div>
        </div>

        <div className="auth-copy">
          Use your Google account to continue. Your first sign-in is your registration—no separate
          form is needed.
        </div>

        {!clientId ? (
          <div className="auth-config-warning" role="alert">
            Google sign-in needs setup. Configure <code>VITE_GOOGLE_CLIENT_ID</code> for the client
            and <code>GOOGLE_CLIENT_ID</code> plus <code>SESSION_SECRET</code> for the server.
          </div>
        ) : (
          <>
            <div className={`google-signin-button ${loading ? 'is-loading' : ''}`} ref={buttonRef} />
            {loading && <div className="auth-status">Signing you in…</div>}
            {scriptError && <div className="auth-error" role="alert">{scriptError}</div>}
          </>
        )}

        {error && <div className="auth-error" role="alert">{error}</div>}
        <div className="auth-footnote">
          Your API keys stay in this browser and are not synced to your Google account.
        </div>
      </section>
    </main>
  );
}
