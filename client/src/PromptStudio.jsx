import React, { useEffect, useRef, useState } from 'react';
import {
  Wand2,
  Upload,
  Image as ImageIcon,
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  X,
  Camera,
  Palette,
  Ratio,
  Lightbulb,
  Layers,
  AlertCircle
} from 'lucide-react';

const MEDIA_TYPES = [
  { value: 'photo', label: 'Photograph' },
  { value: 'vector', label: 'Vector / Illustration' },
  { value: '3d', label: '3D Render' },
  { value: 'ai', label: 'AI Generated Art' }
];

const EMPTY_ASSET = {
  title: '',
  description: '',
  keywords: '',
  mediaType: 'photo',
  category: '',
  thumbnail: '',
  creator: '',
  dimensions: '',
  aspectRatio: ''
};

function CopyButton({ text, label = 'Copy', className = 'btn btn-secondary', onCopied }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard failures
    }
  };
  return (
    <button onClick={copy} className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
      {copied ? <Check size={13} style={{ color: '#34d399' }} /> : <Copy size={13} />}
      {copied ? 'Copied!' : label}
    </button>
  );
}

export default function PromptStudio({ provider = 'groq', model = 'auto', keys = [], showNotice, seed }) {
  const [mode, setMode] = useState('image');
  const [asset, setAsset] = useState(EMPTY_ASSET);
  const [hint, setHint] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);
  const seedRef = useRef('');

  const keysPayload = JSON.stringify((keys || []).filter(Boolean));
  const visionProvider = provider === 'gemini' || provider === 'openai';

  const setField = (name, value) => setAsset((prev) => ({ ...prev, [name]: value }));

  const applySeed = (nextSeed) => {
    setMode('asset');
    setAsset({
      title: nextSeed.title || '',
      description: nextSeed.description || '',
      keywords: Array.isArray(nextSeed.keywords) ? nextSeed.keywords.join(', ') : nextSeed.keywords || '',
      mediaType: String(nextSeed.mediaType || '').toLowerCase().includes('vector')
        ? 'vector'
        : String(nextSeed.mediaType || '').toLowerCase().includes('3d')
        ? '3d'
        : nextSeed.isAI
        ? 'ai'
        : 'photo',
      category: nextSeed.category || '',
      thumbnail: nextSeed.thumbnail || nextSeed.thumbnailHd || '',
      creator: nextSeed.creator || '',
      dimensions: nextSeed.dimensions || (nextSeed.width && nextSeed.height ? `${nextSeed.width} x ${nextSeed.height}` : ''),
      aspectRatio: nextSeed.aspectRatio || ''
    });
  };

  const runAsset = async (payload) => {
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/prompt/asset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          model,
          apiKeys: keysPayload,
          hint,
          asset: {
            ...payload,
            keywords: typeof payload.keywords === 'string'
              ? payload.keywords.split(',').map((k) => k.trim()).filter(Boolean)
              : payload.keywords
          }
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      setResult(json);
      showNotice?.('AI prompt generated!', 'success');
    } catch (err) {
      setError(err.message);
      showNotice?.(err.message, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const runImage = async () => {
    if (!imageFile) {
      setError('Please choose an image first.');
      return;
    }
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append('provider', provider);
      formData.append('model', model);
      formData.append('apiKeys', keysPayload);
      formData.append('hint', hint);
      formData.append('image', imageFile);
      const res = await fetch('/api/prompt/image', { method: 'POST', body: formData });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
      setResult(json);
      showNotice?.('AI prompt generated from image!', 'success');
    } catch (err) {
      setError(err.message);
      showNotice?.(err.message, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const acceptFile = (file) => {
    if (!file || !file.type.startsWith('image/')) {
      setError('Please choose an image file (JPG, PNG, WebP, GIF).');
      return;
    }
    setError(null);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setResult(null);
  };

  useEffect(() => {
    if (!seed) return;
    const key = seed._at || `${seed.id || seed.title || ''}_${seed.thumbnail || ''}`;
    if (seedRef.current === key) return;
    seedRef.current = key;
    applySeed(seed);
    runAsset(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const chip = (label, color = '#a5b4fc') => (
    <span
      key={`${label}`}
      style={{
        padding: '3px 9px',
        borderRadius: '999px',
        fontSize: '0.72rem',
        fontWeight: 600,
        color,
        border: `1px solid ${color}44`,
        background: `${color}14`
      }}
    >
      {label}
    </span>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1180px', margin: '0 auto' }}>
      {/* Hero */}
      <section
        className="glass-panel"
        style={{
          padding: '22px 26px',
          borderRadius: '16px',
          border: '1px solid rgba(217, 70, 239, 0.35)',
          background: 'linear-gradient(135deg, rgba(217,70,239,0.12), rgba(56,189,248,0.06))'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, #d946ef, #8b5cf6)',
              boxShadow: '0 6px 18px rgba(217, 70, 239, 0.45)'
            }}
          >
            <Wand2 size={22} style={{ color: '#fff' }} />
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f8fafc' }}>AI Prompt Studio</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-dim)', marginTop: 2 }}>
              Turn any stock asset or uploaded image into an ultra-accurate text-to-image prompt for Midjourney, Flux, DALL·E, Firefly or Stable Diffusion.
            </div>
          </div>
          <div
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              fontSize: '0.74rem',
              fontWeight: 700,
              color: '#e879f9',
              border: '1px solid rgba(217,70,239,0.35)',
              background: 'rgba(217,70,239,0.10)'
            }}
          >
            Engine: {provider.toUpperCase()} · {model}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '16px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setMode('image')}
            className="btn"
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              fontWeight: 700,
              border: 'none',
              background: mode === 'image' ? 'linear-gradient(135deg, #d946ef, #8b5cf6)' : 'rgba(255,255,255,0.06)',
              color: mode === 'image' ? '#fff' : 'var(--text-muted)'
            }}
          >
            <Upload size={14} /> From Image
          </button>
          <button
            onClick={() => setMode('asset')}
            className="btn"
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              fontSize: '0.82rem',
              fontWeight: 700,
              border: 'none',
              background: mode === 'asset' ? 'linear-gradient(135deg, #38bdf8, #2563eb)' : 'rgba(255,255,255,0.06)',
              color: mode === 'asset' ? '#fff' : 'var(--text-muted)'
            }}
          >
            <ImageIcon size={14} /> From Asset Metadata
          </button>
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(360px, 1.15fr)', gap: '18px', alignItems: 'start' }}>
        {/* Input panel */}
        <section className="glass-panel" style={{ padding: '18px', borderRadius: '14px', border: '1px solid var(--border-subtle)' }}>
          {mode === 'image' ? (
            <>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  acceptFile(e.dataTransfer.files?.[0]);
                }}
                style={{
                  border: `2px dashed ${isDragging ? '#d946ef' : 'rgba(148,163,184,0.35)'}`,
                  borderRadius: '12px',
                  padding: '22px',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: isDragging ? 'rgba(217,70,239,0.10)' : 'rgba(255,255,255,0.02)',
                  minHeight: '180px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden'
                }}
              >
                {previewUrl ? (
                  <img src={previewUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '260px', borderRadius: '8px' }} />
                ) : (
                  <div style={{ color: 'var(--text-dim)' }}>
                    <Upload size={28} style={{ color: '#d946ef', marginBottom: 8 }} />
                    <div style={{ fontWeight: 700, color: '#f8fafc' }}>Drop an image here</div>
                    <div style={{ fontSize: '0.78rem', marginTop: 4 }}>or click to browse · JPG / PNG / WebP</div>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />

              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                <button onClick={runImage} disabled={isLoading || !imageFile} className="btn btn-primary" style={{ flex: 1, minWidth: 160, opacity: isLoading || !imageFile ? 0.55 : 1 }}>
                  {isLoading ? <RefreshCw size={14} className="spin" /> : <Wand2 size={14} />}
                  {isLoading ? 'Analysing image…' : 'Generate Prompt'}
                </button>
                {imageFile && (
                  <button
                    onClick={() => {
                      setImageFile(null);
                      setPreviewUrl('');
                      setResult(null);
                    }}
                    className="btn btn-secondary"
                    title="Remove image"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              {!visionProvider && (
                <div style={{ marginTop: '10px', fontSize: '0.74rem', color: '#fbbf24', display: 'flex', gap: '6px' }}>
                  <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  For the most accurate image analysis, switch the engine to Gemini or OpenAI in Settings. Groq will try its vision models.
                </div>
              )}
            </>
          ) : (
            <>
              <label style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700 }}>Title / Subject</label>
              <input
                value={asset.title}
                onChange={(e) => setField('title', e.target.value)}
                placeholder="e.g. Black textured brush stroke on white background"
                style={{ width: '100%', margin: '6px 0 12px', padding: '9px 12px', borderRadius: '9px', background: 'rgba(10,14,25,0.8)', border: '1px solid var(--border-subtle)', color: '#fff', fontSize: '0.84rem' }}
              />

              <label style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700 }}>Keywords (comma separated)</label>
              <textarea
                value={asset.keywords}
                onChange={(e) => setField('keywords', e.target.value)}
                rows={3}
                placeholder="grunge, texture, brush stroke, black, white, abstract…"
                style={{ width: '100%', margin: '6px 0 12px', padding: '9px 12px', borderRadius: '9px', background: 'rgba(10,14,25,0.8)', border: '1px solid var(--border-subtle)', color: '#fff', fontSize: '0.84rem', resize: 'vertical' }}
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700 }}>Media type</label>
                  <select
                    value={asset.mediaType}
                    onChange={(e) => setField('mediaType', e.target.value)}
                    style={{ width: '100%', marginTop: 6, padding: '9px 10px', borderRadius: '9px', background: 'rgba(10,14,25,0.8)', border: '1px solid var(--border-subtle)', color: '#fff', fontSize: '0.82rem' }}
                  >
                    {MEDIA_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700 }}>Aspect ratio</label>
                  <input
                    value={asset.aspectRatio}
                    onChange={(e) => setField('aspectRatio', e.target.value)}
                    placeholder="3:2"
                    style={{ width: '100%', marginTop: 6, padding: '9px 10px', borderRadius: '9px', background: 'rgba(10,14,25,0.8)', border: '1px solid var(--border-subtle)', color: '#fff', fontSize: '0.82rem' }}
                  />
                </div>
              </div>

              {asset.thumbnail && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '12px', padding: '8px', borderRadius: '9px', background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.2)' }}>
                  <img src={asset.thumbnail} alt="Asset preview" style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: '6px' }} />
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>
                    Preview attached — the AI will visually analyse this exact asset for maximum accuracy.
                  </div>
                </div>
              )}

              <button onClick={() => runAsset(asset)} disabled={isLoading || (!asset.title && !asset.keywords)} className="btn btn-primary" style={{ width: '100%', marginTop: '12px', opacity: isLoading || (!asset.title && !asset.keywords) ? 0.55 : 1 }}>
                {isLoading ? <RefreshCw size={14} className="spin" /> : <Wand2 size={14} />}
                {isLoading ? 'Writing prompt…' : 'Generate Prompt'}
              </button>
            </>
          )}

          <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700, marginTop: '14px' }}>
            Extra instructions (optional)
          </label>
          <input
            value={hint}
            onChange={(e) => setHint(e.target.value)}
            placeholder="e.g. keep it minimal, muted colours, 16:9…"
            style={{ width: '100%', marginTop: 6, padding: '9px 12px', borderRadius: '9px', background: 'rgba(10,14,25,0.8)', border: '1px solid var(--border-subtle)', color: '#fff', fontSize: '0.82rem' }}
          />

          {error && (
            <div style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '9px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', fontSize: '0.8rem', display: 'flex', gap: '7px' }}>
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              {error}
            </div>
          )}
        </section>

        {/* Result panel */}
        <section className="glass-panel" style={{ padding: '18px', borderRadius: '14px', border: '1px solid var(--border-subtle)', minHeight: '420px' }}>
          {!result && !isLoading && (
            <div style={{ height: '100%', minHeight: '380px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', textAlign: 'center', gap: '10px' }}>
              <Sparkles size={30} style={{ color: '#d946ef' }} />
              <div style={{ fontWeight: 700, color: '#f8fafc' }}>Your prompt will appear here</div>
              <div style={{ fontSize: '0.8rem', maxWidth: 320 }}>
                Upload an image or use an asset from the tracker, then press “Generate Prompt”.
              </div>
            </div>
          )}

          {isLoading && (
            <div style={{ height: '100%', minHeight: '380px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-dim)', gap: '12px' }}>
              <RefreshCw size={26} className="spin" style={{ color: '#d946ef' }} />
              <div style={{ fontSize: '0.86rem' }}>Analysing the asset and writing an accurate prompt…</div>
            </div>
          )}

          {result && !isLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#f8fafc' }}>Main Prompt</span>
                {result.usedImage && chip('analysed preview image', '#34d399')}
                {result.modelUsed && chip(result.modelUsed, '#94a3b8')}
                <div style={{ marginLeft: 'auto' }}>
                  <CopyButton text={result.prompt} label="Copy prompt" className="btn btn-primary" />
                </div>
              </div>

              <textarea
                readOnly
                value={result.prompt}
                rows={7}
                style={{ width: '100%', padding: '12px', borderRadius: '10px', background: 'rgba(10,14,25,0.85)', border: '1px solid rgba(217,70,239,0.35)', color: '#f8fafc', fontSize: '0.86rem', lineHeight: 1.55, resize: 'vertical' }}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {result.style && chip(`Style: ${result.style}`, '#c084fc')}
                {result.medium && chip(`Medium: ${result.medium}`, '#38bdf8')}
                {result.aspectRatio && chip(`AR: ${result.aspectRatio}`, '#34d399')}
                {result.camera && result.camera !== 'n/a' && chip(`Camera: ${result.camera}`, '#fbbf24')}
                {result.lighting && chip(`Light: ${result.lighting}`, '#f472b6')}
              </div>

              {result.negativePrompt && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 6 }}>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#fbbf24' }}>Negative Prompt</span>
                    <CopyButton text={result.negativePrompt} label="Copy" />
                  </div>
                  <div style={{ padding: '10px 12px', borderRadius: '9px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.25)', color: '#fde68a', fontSize: '0.8rem', lineHeight: 1.5 }}>
                    {result.negativePrompt}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {[
                  ['Midjourney', result.midjourneyPrompt, '#a855f7'],
                  ['DALL·E 3', result.dallePrompt, '#38bdf8'],
                  ['Stable Diffusion', result.stableDiffusionPrompt, '#34d399']
                ].filter(([, text]) => text).map(([name, text, color]) => (
                  <div key={name} style={{ borderRadius: '9px', border: `1px solid ${color}33`, background: `${color}0d`, padding: '8px 10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: 4 }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 800, color }}>{name}</span>
                      <div style={{ marginLeft: 'auto' }}>
                        <CopyButton text={text} label="Copy" />
                      </div>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>{text}</div>
                  </div>
                ))}
              </div>

              {result.colorPalette?.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Palette size={13} style={{ color: 'var(--text-dim)' }} />
                  {result.colorPalette.map((c, i) => chip(c, ['#f87171', '#fbbf24', '#34d399', '#38bdf8', '#c084fc'][i % 5]))}
                </div>
              )}

              {result.keywords?.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <Layers size={13} style={{ color: 'var(--text-dim)' }} />
                  {result.keywords.map((k) => chip(k, '#94a3b8'))}
                </div>
              )}

              {result.accuracyNotes && (
                <div style={{ padding: '10px 12px', borderRadius: '9px', background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.22)', fontSize: '0.78rem', color: '#bae6fd', lineHeight: 1.5 }}>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', marginRight: 6 }}>
                    <Lightbulb size={12} /> To match the original:
                  </strong>
                  {result.accuracyNotes}
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => (mode === 'image' ? runImage() : runAsset(asset))}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <RefreshCw size={13} /> Regenerate
                </button>
                <button
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <X size={13} /> Clear
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textAlign: 'center', lineHeight: 1.55 }}>
        Prompts avoid brand names, logos and readable text. For best accuracy use Gemini or OpenAI with the asset preview attached.
        <br />
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <Camera size={11} /> Photos get camera/lighting hints
          <Ratio size={11} style={{ marginLeft: 8 }} /> Vectors get clean-shape/line-style hints
        </span>
      </div>
    </div>
  );
}
