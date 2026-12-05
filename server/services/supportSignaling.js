import { randomBytes, timingSafeEqual } from 'crypto';
import { WebSocket, WebSocketServer } from 'ws';

const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_ACTIVE_SESSIONS = 200;
const MAX_SIGNAL_BYTES = 48 * 1024;
const SESSION_CREATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_SESSION_CREATES_PER_WINDOW = 5;
const SUPPORT_PATH = '/ws/support';

export function isAllowedSupportOrigin(origin, hostHeader, allowedOrigins) {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;

  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host === hostHeader) return true;

    const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
    const requestHost = new URL(`http://${hostHeader}`).hostname;
    return localHosts.has(parsedOrigin.hostname) && localHosts.has(requestHost);
  } catch {
    return false;
  }
}

function writeUpgradeError(socket, status, message) {
  const body = Buffer.from(message);
  socket.end(
    `HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.length}\r\n\r\n${message}`
  );
}

function sameSecret(provided, expected) {
  if (
    typeof provided !== 'string' ||
    typeof expected !== 'string' ||
    !/^[a-f0-9]{64}$/.test(provided) ||
    provided.length !== expected.length
  ) return false;
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function publicIdentity(identity) {
  return {
    username: identity.username,
    displayName: identity.displayName,
  };
}

export function createSupportSignaling(server, originList = process.env.SUPPORT_ALLOWED_ORIGINS || '') {
  const sessions = new Map();
  const creationAttempts = new Map();
  const allowedOrigins = new Set(originList.split(',').map((origin) => origin.trim()).filter(Boolean));
  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_SIGNAL_BYTES,
    perMessageDeflate: false,
  });

  function endSession(session, reason) {
    if (sessions.get(session.code) !== session) return;
    sessions.delete(session.code);
    clearTimeout(session.expiryTimer);
    for (const socket of [session.host, session.viewer]) {
      if (socket?.readyState !== WebSocket.OPEN) continue;
      socket.send(JSON.stringify({ type: 'ended', reason }));
      socket.close(1000, 'Session ended');
    }
  }

  function createSession(clientIp, hostIdentity) {
    const now = Date.now();
    const clientKey = clientIp || 'unknown';
    const attempts = (creationAttempts.get(clientKey) || []).filter(
      (timestamp) => now - timestamp < SESSION_CREATE_WINDOW_MS
    );
    if (attempts.length >= MAX_SESSION_CREATES_PER_WINDOW) {
      const error = new Error('Too many support sessions were created. Please wait a few minutes.');
      error.statusCode = 429;
      throw error;
    }
    attempts.push(now);
    creationAttempts.set(clientKey, attempts);

    if (creationAttempts.size > 10000) {
      for (const [ip, timestamps] of creationAttempts) {
        if (timestamps.every((timestamp) => now - timestamp >= SESSION_CREATE_WINDOW_MS)) {
          creationAttempts.delete(ip);
        }
      }
    }
    if (sessions.size >= MAX_ACTIVE_SESSIONS) {
      const error = new Error('The support service is busy. Please try again later.');
      error.statusCode = 503;
      throw error;
    }

    let code;
    do {
      code = randomBytes(16).toString('hex').toUpperCase();
    } while (sessions.has(code));

    const session = {
      code,
      hostToken: randomBytes(32).toString('hex'),
      hostIdentity,
      viewerIdentity: null,
      viewerToken: null,
      host: null,
      viewer: null,
      expiryTimer: null,
    };
    session.expiryTimer = setTimeout(() => endSession(session, 'expired'), SESSION_TTL_MS);
    session.expiryTimer.unref?.();
    sessions.set(code, session);

    return {
      code,
      hostToken: session.hostToken,
      host: publicIdentity(hostIdentity),
      expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
    };
  }

  function reserveViewer(code, viewerIdentity) {
    const session = sessions.get(code);
    if (!session) {
      const error = new Error('Support session not found or expired.');
      error.statusCode = 404;
      throw error;
    }
    if (!session.host || session.viewer) {
      const error = new Error('This support session is not available.');
      error.statusCode = 409;
      throw error;
    }
    if (session.hostIdentity.id === viewerIdentity.id) {
      const error = new Error('Sign in with a different account to join as the viewer.');
      error.statusCode = 400;
      throw error;
    }
    if (session.viewerIdentity && session.viewerIdentity.id !== viewerIdentity.id) {
      const error = new Error('This session has already been reserved by another account.');
      error.statusCode = 409;
      throw error;
    }
    if (!session.viewerToken) {
      session.viewerToken = randomBytes(32).toString('hex');
      session.viewerIdentity = viewerIdentity;
    }
    return {
      viewerToken: session.viewerToken,
      host: publicIdentity(session.hostIdentity),
      viewer: publicIdentity(session.viewerIdentity),
    };
  }

  function rejectUpgrade(socket, status, message) {
    writeUpgradeError(socket, status, message);
  }

  function handleUpgrade(request, socket, head) {
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      rejectUpgrade(socket, '400 Bad Request', 'Invalid request');
      return;
    }
    if (url.pathname !== SUPPORT_PATH) {
      rejectUpgrade(socket, '404 Not Found', 'Not found');
      return;
    }

    if (!isAllowedSupportOrigin(request.headers.origin, request.headers.host, allowedOrigins)) {
      rejectUpgrade(socket, '403 Forbidden', 'Origin not allowed');
      return;
    }

    const code = url.searchParams.get('code') || '';
    const role = url.searchParams.get('role') || '';
    const session = sessions.get(code);
    if (!/^[A-F0-9]{32}$/.test(code) || !session) {
      rejectUpgrade(socket, '404 Not Found', 'Support session not found or expired');
      return;
    }

    if (role === 'host') {
      if (!sameSecret(url.searchParams.get('token'), session.hostToken)) {
        rejectUpgrade(socket, '403 Forbidden', 'Host authorization failed');
        return;
      }
      if (session.host) {
        rejectUpgrade(socket, '409 Conflict', 'Host is already connected');
        return;
      }
    } else if (role === 'viewer') {
      if (
        !session.host ||
        session.viewer ||
        !session.viewerIdentity ||
        !sameSecret(url.searchParams.get('token'), session.viewerToken)
      ) {
        rejectUpgrade(socket, '409 Conflict', 'Session is not available for a viewer');
        return;
      }
    } else {
      rejectUpgrade(socket, '400 Bad Request', 'Invalid session role');
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (webSocket) => {
      webSocket.role = role;
      webSocket.session = session;
      if (role === 'host') {
        session.host = webSocket;
        webSocket.send(JSON.stringify({
          type: 'host-ready',
          host: publicIdentity(session.hostIdentity),
        }));
      } else {
        session.viewerToken = null;
        session.viewer = webSocket;
        webSocket.send(JSON.stringify({
          type: 'joined',
          host: publicIdentity(session.hostIdentity),
        }));
        session.host.send(JSON.stringify({
          type: 'viewer-joined',
          viewer: publicIdentity(session.viewerIdentity),
        }));
      }

      webSocket.on('message', (buffer) => {
        let message;
        try {
          message = JSON.parse(buffer.toString());
        } catch {
          webSocket.close(1008, 'Invalid message');
          return;
        }

        if (message?.type === 'end' || message?.type === 'leave') {
          if (message.type === 'end' && webSocket.role !== 'host') {
            webSocket.close(1008, 'Only the host can end a session');
            return;
          }
          endSession(session, message.type === 'end' ? 'host-ended' : 'participant-left');
          return;
        }

        if (message?.type !== 'signal' || !message.payload || Array.isArray(message.payload)) {
          webSocket.close(1008, 'Invalid signaling message');
          return;
        }

        const signalType = message.signalType;
        const allowed = webSocket.role === 'host'
          ? ['offer', 'ice']
          : ['answer', 'ice'];
        if (!allowed.includes(signalType)) {
          webSocket.close(1008, 'Signal type not allowed for this role');
          return;
        }

        if (signalType === 'ice') {
          if (typeof message.payload.candidate !== 'string' || message.payload.candidate.length > 4096) {
            webSocket.close(1008, 'Invalid ICE candidate');
            return;
          }
        } else if (
          message.payload.type !== signalType ||
          typeof message.payload.sdp !== 'string' ||
          message.payload.sdp.length > MAX_SIGNAL_BYTES
        ) {
          webSocket.close(1008, 'Invalid session description');
          return;
        }

        const recipient = webSocket.role === 'host' ? session.viewer : session.host;
        if (!recipient || recipient.readyState !== WebSocket.OPEN) {
          webSocket.close(1008, 'Other participant is not connected');
          return;
        }
        recipient.send(JSON.stringify({ type: 'signal', signalType, payload: message.payload }));
      });

      webSocket.on('close', () => endSession(session, 'participant-left'));
      webSocket.on('error', () => endSession(session, 'connection-error'));
    });
  }

  server.on('upgrade', handleUpgrade);

  return {
    createSession,
    reserveViewer,
    close() {
      server.off('upgrade', handleUpgrade);
      for (const session of sessions.values()) endSession(session, 'server-shutdown');
      webSocketServer.close();
    },
  };
}
