import React, { useState } from 'react';
import { Key, Plus, Trash2, RefreshCw, Power, ShieldCheck, AlertTriangle, ExternalLink } from 'lucide-react';

const PROVIDER_KEY_GUIDES = {
  groq: {
    url: 'https://console.groq.com/keys',
    description: 'Sign in to Groq Console → API Keys → Create API Key. Copy the key and paste it below.'
  },
  gemini: {
    url: 'https://aistudio.google.com/app/apikey',
    description: 'Open Google AI Studio → Create API key. Copy the key and paste it below.'
  },
  openai: {
    url: 'https://platform.openai.com/api-keys',
    description: 'Open API keys → Create new secret key. Copy it now; API billing is separate from ChatGPT.'
  }
};

function maskKey(value) {
  const v = String(value || '');
  if (v.length <= 12) return v;
  return `${v.slice(0, 7)}…${v.slice(-4)}`;
}

function formatQuota(quota) {
  if (!quota) return '';
  const parts = [];

  const rem = Number(quota.remainingRequests);
  const lim = Number(quota.limitRequests);
  if (Number.isFinite(rem) && Number.isFinite(lim)) {
    parts.push(`${rem.toLocaleString()} / ${lim.toLocaleString()} reqs`);
  } else if (quota.remainingRequests) {
    parts.push(String(quota.remainingRequests));
  }

  const remT = Number(quota.remainingTokens);
  const limT = Number(quota.limitTokens);
  if (Number.isFinite(remT) && Number.isFinite(limT)) {
    parts.push(`${remT.toLocaleString()} / ${limT.toLocaleString()} tokens`);
  } else if (quota.remainingTokens) {
    parts.push(String(quota.remainingTokens));
  }

  if (quota.availableModels) parts.push(`${quota.availableModels} models`);

  return parts.join(' • ');
}

function statusInfo(key) {
  if (!key.enabled) return { cls: 'disabled', label: 'Disabled' };
  if (key.status === 'exhausted') return { cls: 'exhausted', label: 'Limit Reached' };
  if (key.status === 'invalid') return { cls: 'invalid', label: 'Invalid' };
  if (key.status === 'active') return { cls: 'active', label: 'Active' };
  return { cls: 'unknown', label: 'Not Checked' };
}

export default function KeyManager({
  provider,
  providerLabel,
  placeholder,
  keys = [],
  checkingIds = [],
  isCheckingAll = false,
  onAdd,
  onRemove,
  onToggle,
  onCheck,
  onCheckAll
}) {
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const keyGuide = PROVIDER_KEY_GUIDES[provider];

  const addSubmit = (e) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    onAdd?.(newKey.trim(), newLabel.trim());
    setNewKey('');
    setNewLabel('');
  };

  return (
    <div className="km-wrap">
      <div className="km-header">
        <div className="km-title">
          <Key size={15} style={{ color: 'var(--accent-emerald)' }} />
          <span>{providerLabel} API Keys</span>
          <span className="km-count">
            {keys.filter((k) => k.enabled).length}/{keys.length}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-secondary km-refresh"
          onClick={() => onCheckAll?.()}
          disabled={isCheckingAll || keys.length === 0}
        >
          <RefreshCw size={13} className={isCheckingAll ? 'spinner' : ''} />
          {isCheckingAll ? 'Checking…' : 'Refresh Limits'}
        </button>
      </div>

      {keyGuide && (
        <div className="km-provider-guide">
          <span>{keyGuide.description}</span>
          <a
            className="btn btn-secondary km-get-key"
            href={keyGuide.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={13} />
            Get API Key
          </a>
        </div>
      )}

      <form className="km-add" onSubmit={addSubmit}>
        <input
          type="password"
          className="custom-input km-key-input"
          placeholder={placeholder}
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
          autoComplete="off"
        />
        <input
          type="text"
          className="custom-input km-label-input"
          placeholder="Label (optional)"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
        />
        <button type="submit" className="btn btn-primary km-add-btn" disabled={!newKey.trim()}>
          <Plus size={14} />
          Add
        </button>
      </form>

      {keys.length === 0 ? (
        <div className="km-empty">
          No {providerLabel} keys yet. Add one or more keys above — when the first key hits its
          limit the app will automatically switch to the next one.
        </div>
      ) : (
        <div className="km-list">
          {keys.map((k, idx) => {
            const st = statusInfo(k);
            const checking = checkingIds.includes(k.id);
            const quotaText = formatQuota(k.quota);

            return (
              <div key={k.id} className={`km-row ${k.enabled ? '' : 'is-disabled'}`}>
                <span className={`km-dot ${st.cls}`} title={st.label} />

                <div className="km-row-main">
                  <div className="km-row-top">
                    <span className="km-label">{k.label || `Key ${idx + 1}`}</span>
                    <span className={`km-status ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="km-key">{maskKey(k.value)}</div>
                  {(quotaText || k.message) && (
                    <div className="km-meta">
                      {quotaText && <span>{quotaText}</span>}
                      {k.message && (
                        <span className="km-msg" title={k.message}>
                          {k.message.length > 70 ? `${k.message.slice(0, 70)}…` : k.message}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="km-actions">
                  <button
                    type="button"
                    className="km-icon-btn"
                    title="Check this key's limit"
                    onClick={() => onCheck?.(k.id)}
                    disabled={checking}
                  >
                    <RefreshCw size={13} className={checking ? 'spinner' : ''} />
                  </button>
                  <button
                    type="button"
                    className={`km-icon-btn ${k.enabled ? 'on' : ''}`}
                    title={k.enabled ? 'Disable key' : 'Enable key'}
                    onClick={() => onToggle?.(k.id)}
                  >
                    <Power size={13} />
                  </button>
                  <button
                    type="button"
                    className="km-icon-btn danger"
                    title="Remove key"
                    onClick={() => onRemove?.(k.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="km-hint">
        <ShieldCheck size={13} />
        Keys are tried top to bottom. When a key runs out of quota it is marked
        <strong> Limit Reached</strong> and the next active key is used automatically.
        <AlertTriangle size={13} style={{ marginLeft: 4 }} />
        Keys are stored only in this browser.
      </div>
    </div>
  );
}
