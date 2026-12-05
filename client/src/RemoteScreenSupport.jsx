import { useEffect, useRef, useState } from 'react';
import {
  CircleStop,
  Copy,
  Eye,
  Monitor,
  ShieldCheck,
  UserRoundCheck,
  Users,
} from 'lucide-react';
import { supabase } from './supabaseClient.js';

function getSupportSocketUrl(code, role, token) {
  const url = new URL('/ws/support', window.location.href);
  url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('code', code);
  url.searchParams.set('role', role);
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

export default function RemoteScreenSupport() {
  const [mode, setMode] = useState('choose');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('idle');
  const [code, setCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [hostConsent, setHostConsent] = useState(false);
  const [viewerConsent, setViewerConsent] = useState(false);
  const [notice, setNotice] = useState('');
  const [ownIdentity, setOwnIdentity] = useState(null);
  const [peerIdentity, setPeerIdentity] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const socketRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const roleRef = useRef('');
  const startingRef = useRef(false);

  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [status]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => () => {
    socketRef.current?.close();
    peerRef.current?.close();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function closeMedia() {
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    pendingCandidatesRef.current = [];
    setRemoteStream(null);
  }

  function finishSession(message = 'The support session has ended.', notifyPeer = true) {
    const socket = socketRef.current;
    if (notifyPeer && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: roleRef.current === 'host' ? 'end' : 'leave' }));
    }
    socketRef.current = null;
    socket?.close();
    closeMedia();
    setStatus('ended');
    setNotice(message);
  }

  function sendSignal(signalType, payload) {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setNotice('The support connection was interrupted. Stop this session and start a new one.');
      return;
    }
    socket.send(JSON.stringify({ type: 'signal', signalType, payload }));
  }

  function createPeerConnection() {
    if (peerRef.current) return peerRef.current;
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    peer.onicecandidate = (event) => {
      if (event.candidate) sendSignal('ice', event.candidate.toJSON());
    };
    peer.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) setRemoteStream(stream);
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') {
        setStatus('connected');
        setNotice('');
      } else if (peer.connectionState === 'failed') {
        setNotice('A direct connection could not be made. This free setup has no TURN relay; some networks block direct sharing.');
      }
    };
    peerRef.current = peer;
    return peer;
  }

  async function applySignal(signalType, payload, currentRole) {
    const peer = createPeerConnection();
    if (signalType === 'ice') {
      if (!payload || typeof payload.candidate !== 'string') return;
      const candidate = new RTCIceCandidate(payload);
      if (!peer.remoteDescription) {
        pendingCandidatesRef.current.push(candidate);
      } else {
        await peer.addIceCandidate(candidate);
      }
      return;
    }

    if (signalType === 'offer' && currentRole === 'viewer') {
      await peer.setRemoteDescription(new RTCSessionDescription(payload));
      for (const candidate of pendingCandidatesRef.current.splice(0)) {
        await peer.addIceCandidate(candidate);
      }
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      sendSignal('answer', peer.localDescription.toJSON());
      setStatus('connecting-media');
      return;
    }

    if (signalType === 'answer' && currentRole === 'host') {
      await peer.setRemoteDescription(new RTCSessionDescription(payload));
      for (const candidate of pendingCandidatesRef.current.splice(0)) {
        await peer.addIceCandidate(candidate);
      }
    }
  }

  function connectSocket(nextRole, nextCode, token = '') {
    const socket = new WebSocket(getSupportSocketUrl(nextCode, nextRole, token));
    socketRef.current = socket;
    socket.onopen = () => {
      setStatus(nextRole === 'host' ? 'waiting' : 'waiting-offer');
      setNotice(nextRole === 'host' ? 'Code ready. Waiting for your guest to join.' : 'Connected to the session. Waiting for the host to start sharing.');
    };
    socket.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'error') {
          setNotice(message.message || 'The support session could not be joined.');
          finishSession(message.message || 'The support session could not be joined.', false);
        } else if (message.type === 'viewer-joined' && nextRole === 'host') {
          setPeerIdentity(message.viewer);
          setStatus('viewer-ready');
          setNotice('Your guest joined. Start sharing only when you are ready.');
        } else if (message.type === 'host-ready' && nextRole === 'host') {
          setOwnIdentity(message.host);
        } else if (message.type === 'joined' && nextRole === 'viewer') {
          setPeerIdentity(message.host);
          setStatus('waiting-offer');
          setNotice('Joined. Your screen is not being shared until the host chooses to start.');
        } else if (message.type === 'signal') {
          await applySignal(message.signalType, message.payload, nextRole);
        } else if (message.type === 'ended') {
          const endMessage = message.reason === 'expired'
            ? 'The 15-minute session expired.'
            : message.reason === 'host-ended'
              ? 'The host ended the support session.'
              : 'The other participant left. The session is closed.';
          finishSession(endMessage, false);
        }
      } catch (error) {
        setNotice(`Support connection error: ${error.message}`);
        finishSession('The support session stopped because of a connection error.', true);
      }
    };
    socket.onerror = () => {
      setNotice('Could not connect to the support server. Check that the app is deployed over HTTPS and try again.');
    };
    socket.onclose = () => {
      if (socketRef.current === socket) {
        socketRef.current = null;
        closeMedia();
        setStatus('ended');
      }
    };
  }

  async function createSession() {
    setNotice('');
    roleRef.current = 'host';
    setRole('host');
    setHostConsent(false);
    setMode('host');
    setStatus('connecting');
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) throw new Error('Your login expired. Sign in again to start support.');
      const response = await fetch('/api/support/sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not create a support session.');
      setCode(result.code);
      setOwnIdentity(result.host);
      connectSocket('host', result.code, result.hostToken);
    } catch (error) {
      setNotice(error.message);
      setStatus('ended');
    }
  }

  async function joinSession(event) {
    event.preventDefault();
    const normalizedCode = joinCode.replace(/[^a-f0-9]/gi, '').toUpperCase();
    if (!viewerConsent) {
      setNotice('Confirm the screen-only and network privacy details before joining.');
      return;
    }
    if (normalizedCode.length !== 32) {
      setNotice('Enter the complete 32-character session code.');
      return;
    }
    setNotice('');
    roleRef.current = 'viewer';
    setRole('viewer');
    setMode('viewer');
    setStatus('connecting');
    setViewerConsent(false);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data.session) throw new Error('Your login expired. Sign in again to join support.');
      const response = await fetch(`/api/support/sessions/${normalizedCode}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not join this support session.');
      setOwnIdentity(result.viewer);
      setPeerIdentity(result.host);
      connectSocket('viewer', normalizedCode, result.viewerToken);
    } catch (error) {
      setNotice(error.message);
      setStatus('ended');
    }
  }

  async function startSharing() {
    if (startingRef.current) return;
    startingRef.current = true;
    setStatus('connecting-media');
    setNotice('Choose a screen in the browser permission dialog. Nothing is shared until you select one.');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice('Screen sharing requires a supported browser and a secure HTTPS page (or localhost).');
      setStatus('viewer-ready');
      startingRef.current = false;
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        finishSession('You stopped screen sharing.', true);
      }, { once: true });

      const peer = createPeerConnection();
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      sendSignal('offer', peer.localDescription.toJSON());
      setStatus('connecting-media');
      setNotice('Your selected screen is being offered to the guest. You can stop sharing at any time.');
    } catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
        setNotice('Screen selection was cancelled. No screen is being shared; you can choose again.');
      } else {
        closeMedia();
        setNotice(`Could not start screen sharing: ${error.message}`);
      }
      setStatus('viewer-ready');
    } finally {
      startingRef.current = false;
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('Session code copied. Send it only to the person you trust.');
    } catch {
      setNotice('Copy is unavailable. Select and copy the code manually.');
    }
  }

  return (
    <section className="friend-screen-panel glass-panel remote-support-panel">
      <div className="friend-screen-heading">
        <div><Monitor size={19} /><div><h2>Remote screen support</h2><p>Consent-based, view-only screen sharing</p></div></div>
        <span className="friend-local-badge"><Eye size={14} /> No device control</span>
      </div>

      <div className="remote-support-safety">
        <ShieldCheck size={17} />
        <span>The host must choose a screen and can stop sharing at any time. The viewer cannot click, type, access files, or control the device.</span>
      </div>

      {notice && <div className="friend-storage-warning remote-support-notice" role="status">{notice}</div>}

      {mode === 'choose' || status === 'ended' ? (
        <div className="remote-support-choices">
          <button type="button" className="remote-support-choice" onClick={createSession}>
            <Monitor size={20} />
            <strong>Share my screen</strong>
            <span>Create a one-time code for a trusted viewer.</span>
          </button>
          <form className="remote-support-choice remote-support-join" onSubmit={joinSession}>
            <Users size={20} />
            <strong>View a shared screen</strong>
            <label htmlFor="support-code">Session code</label>
            <input
              id="support-code"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              placeholder="Paste the 32-character code"
              autoComplete="off"
              maxLength={40}
            />
            <label className="remote-support-viewer-consent">
              <input
                type="checkbox"
                checked={viewerConsent}
                onChange={(event) => setViewerConsent(event.target.checked)}
              />
              <span>I understand I can only view the selected screen, and direct connection may reveal network addresses.</span>
            </label>
            <button type="submit" className="btn btn-secondary" disabled={!joinCode.trim() || !viewerConsent}>
              <UserRoundCheck size={15} /> Join session
            </button>
          </form>
        </div>
      ) : (
        <div className="remote-support-session">
          {role === 'host' && code && (
            <div className="remote-support-code">
              <div><small>One-time session code · expires after 15 minutes</small><code>{code}</code></div>
              <button type="button" className="btn btn-secondary" onClick={copyCode}><Copy size={15} /> Copy code</button>
            </div>
          )}

          <div className="remote-support-status">
            <span className={`remote-support-status-dot ${status === 'connected' ? 'connected' : ''}`} />
            <strong>
              {status === 'connecting' ? 'Connecting…'
                : status === 'waiting' ? 'Waiting for your guest'
                  : status === 'viewer-ready' ? 'Guest joined'
                    : status === 'waiting-offer' ? 'Waiting for the host'
                      : status === 'connecting-media' ? 'Establishing screen connection…'
                        : status === 'connected' ? 'Screen sharing is live'
                          : 'Session ended'}
            </strong>
          </div>
          {peerIdentity && (
            <div className="remote-support-peer">
              {role === 'host' ? 'Sharing with' : 'Viewing'}
              <strong>{peerIdentity.displayName}</strong>
              <span>@{peerIdentity.username}</span>
            </div>
          )}
          {role === 'host' && ownIdentity && (
            <small className="remote-support-own-identity">Signed in as @{ownIdentity.username}</small>
          )}

          {role === 'host' && status === 'viewer-ready' && (
            <div className="remote-support-consent">
              <label>
                <input
                  type="checkbox"
                  checked={hostConsent}
                  onChange={(event) => setHostConsent(event.target.checked)}
                />
                <span>I trust this guest. The selected screen will be visible to them, and direct WebRTC may reveal network addresses to the peer and STUN service.</span>
              </label>
              <button type="button" className="btn btn-primary remote-support-start" onClick={startSharing} disabled={!hostConsent}>
                <Monitor size={16} /> Choose screen and start sharing
              </button>
            </div>
          )}

          {role === 'host' && localStreamRef.current && (
            <video className="friend-screen-video remote-support-video" ref={localVideoRef} autoPlay muted playsInline />
          )}
          {role === 'viewer' && remoteStream && (
            <video className="friend-screen-video remote-support-video" ref={remoteVideoRef} autoPlay playsInline />
          )}

          <button type="button" className="btn btn-secondary friend-stop-button" onClick={() => finishSession('You ended the support session.', true)}>
            <CircleStop size={16} /> End session
          </button>
        </div>
      )}

      <p className="friend-screen-disclaimer">
        A private code is a temporary bearer invitation—share it out of band only with the intended person. Screen sharing needs HTTPS.
        Direct WebRTC may reveal network addresses to both participants and the STUN provider. This free connection has no TURN relay,
        so some networks may not connect. Sessions expire after 15 minutes.
      </p>
    </section>
  );
}
