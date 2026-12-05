import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileText,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from './supabaseClient.js';
import RemoteScreenSupport from './RemoteScreenSupport.jsx';

const FILE_BUCKET = 'friend-circle-files';
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MESSAGE_PAGE_SIZE = 50;

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function addUniqueMessage(current, message) {
  if (current.some((item) => item.id === message.id)) return current;
  return [...current, message].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

function mergeMessages(current, loaded, userId, friendId) {
  const byId = new Map(loaded.map((message) => [message.id, message]));
  for (const message of current) {
    const belongsToConversation =
      (message.sender_id === userId && message.recipient_id === friendId) ||
      (message.sender_id === friendId && message.recipient_id === userId);
    if (belongsToConversation && !byId.has(message.id)) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

export default function FriendNetwork({ profile }) {
  const [friends, setFriends] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [messages, setMessages] = useState([]);
  const [usernameQuery, setUsernameQuery] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [connectionError, setConnectionError] = useState('');
  const [actionError, setActionError] = useState('');
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);

  const selectedFriend = friends.find((friend) => friend.id === selectedFriendId);

  const refreshConnections = useCallback(async () => {
    try {
      const request = (column, status) =>
        supabase
          .from('friend_requests')
          .select('id, sender_id, receiver_id, status, created_at')
          .eq(column, profile.id)
          .eq('status', status)
          .order('created_at', { ascending: false });

      const [incomingResult, outgoingResult, sentAcceptedResult, receivedAcceptedResult] = await Promise.all([
        request('receiver_id', 'pending'),
        request('sender_id', 'pending'),
        request('sender_id', 'accepted'),
        request('receiver_id', 'accepted'),
      ]);
      for (const result of [incomingResult, outgoingResult, sentAcceptedResult, receivedAcceptedResult]) {
        if (result.error) throw result.error;
      }

      const incomingRows = incomingResult.data || [];
      const outgoingRows = outgoingResult.data || [];
      const acceptedRows = [...(sentAcceptedResult.data || []), ...(receivedAcceptedResult.data || [])];
      const otherUserIds = [...new Set([
        ...incomingRows.map((row) => row.sender_id),
        ...outgoingRows.map((row) => row.receiver_id),
        ...acceptedRows.map((row) => row.sender_id === profile.id ? row.receiver_id : row.sender_id),
      ])];

      let profileMap = new Map();
      if (otherUserIds.length) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, display_name')
          .in('id', otherUserIds);
        if (error) throw error;
        profileMap = new Map((data || []).map((item) => [item.id, item]));
      }

      setFriends(
        acceptedRows
          .map((row) => profileMap.get(row.sender_id === profile.id ? row.receiver_id : row.sender_id))
          .filter(Boolean)
          .sort((a, b) => a.username.localeCompare(b.username))
      );
      setIncomingRequests(incomingRows.map((row) => ({ ...row, sender: profileMap.get(row.sender_id) })).filter((row) => row.sender));
      setOutgoingRequests(outgoingRows.map((row) => ({ ...row, receiver: profileMap.get(row.receiver_id) })).filter((row) => row.receiver));
      setConnectionError('');
    } catch (error) {
      setConnectionError(`Could not load friends: ${error.message}`);
    } finally {
      setLoadingConnections(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void refreshConnections();
    const channel = supabase
      .channel(`friend-circle-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => {
        void refreshConnections();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: message }) => {
        if (
          (message.sender_id === profile.id && message.recipient_id === selectedFriendId) ||
          (message.recipient_id === profile.id && message.sender_id === selectedFriendId)
        ) {
          setMessages((current) => addUniqueMessage(current, message));
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile.id, refreshConnections, selectedFriendId]);

  useEffect(() => {
    if (!selectedFriendId) {
      setMessages([]);
      setHasOlderMessages(false);
      setLoadingMessages(false);
      return undefined;
    }

    let active = true;
    setMessages([]);
    setHasOlderMessages(false);
    setLoadingMessages(true);
    const loadMessages = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('id, sender_id, recipient_id, body, attachment_path, attachment_name, attachment_size, attachment_type, created_at')
        .in('sender_id', [profile.id, selectedFriendId])
        .in('recipient_id', [profile.id, selectedFriendId])
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(MESSAGE_PAGE_SIZE);
      if (!active) return;
      if (error) {
        setActionError(`Could not load messages: ${error.message}`);
      } else {
        setMessages((current) => mergeMessages(current, [...(data || [])].reverse(), profile.id, selectedFriendId));
        setHasOlderMessages((data || []).length === MESSAGE_PAGE_SIZE);
        setActionError('');
      }
      setLoadingMessages(false);
    };
    void loadMessages().catch((error) => {
      if (!active) return;
      setActionError(`Could not load messages: ${error.message}`);
      setLoadingMessages(false);
    });

    return () => {
      active = false;
    };
  }, [profile.id, selectedFriendId]);

  async function loadOlderMessages() {
    if (!selectedFriend || !hasOlderMessages || loadingOlderMessages || messages.length === 0) return;
    const oldestMessage = messages[0];
    setLoadingOlderMessages(true);
    setActionError('');
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('id, sender_id, recipient_id, body, attachment_path, attachment_name, attachment_size, attachment_type, created_at')
        .in('sender_id', [profile.id, selectedFriend.id])
        .in('recipient_id', [profile.id, selectedFriend.id])
        .or(
          `created_at.lt.${oldestMessage.created_at},and(created_at.eq.${oldestMessage.created_at},id.lt.${oldestMessage.id})`
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(MESSAGE_PAGE_SIZE);
      if (error) throw error;
      setMessages((current) => mergeMessages(current, [...(data || [])].reverse(), profile.id, selectedFriend.id));
      setHasOlderMessages(data.length === MESSAGE_PAGE_SIZE);
    } catch (error) {
      setActionError(`Could not load older messages: ${error.message}`);
    } finally {
      setLoadingOlderMessages(false);
    }
  }

  async function searchFriend(event) {
    event.preventDefault();
    setActionError('');
    setSearchResult(null);
    const username = usernameQuery.trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      setActionError('Enter a username with 3–24 lowercase letters, numbers, or underscores.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, display_name')
        .eq('username', username)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setActionError('No account found with that username.');
      } else if (data.id === profile.id) {
        setActionError('That is your own username.');
      } else if (friends.some((friend) => friend.id === data.id)) {
        setActionError('You are already friends.');
      } else {
        setSearchResult(data);
      }
    } catch (error) {
      setActionError(`Could not search usernames: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendFriendRequest() {
    if (!searchResult) return;
    setBusy(true);
    setActionError('');
    try {
      const { error } = await supabase.from('friend_requests').insert({
        sender_id: profile.id,
        receiver_id: searchResult.id,
        status: 'pending',
      });
      if (error) {
        if (error.code === '23505') throw new Error('A request already exists, or you are already friends.');
        throw error;
      }
      setActionError(`Friend request sent to @${searchResult.username}.`);
      setSearchResult(null);
      setUsernameQuery('');
      await refreshConnections();
    } catch (error) {
      setActionError(`Could not send friend request: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function respondToRequest(requestId, status) {
    setBusy(true);
    setActionError('');
    try {
      const { data, error } = await supabase
        .from('friend_requests')
        .update({ status })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('This request is no longer pending. Refresh your friend list.');
      await refreshConnections();
    } catch (error) {
      setActionError(`Could not update friend request: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!selectedFriend || (!draft.trim() && !attachment)) return;
    if (attachment && attachment.size > MAX_FILE_BYTES) {
      setActionError('Files must be 20 MB or smaller.');
      return;
    }

    setBusy(true);
    setActionError('');
    let uploadedPath = '';
    try {
      if (attachment) {
        const safeName = attachment.name.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'shared-file';
        uploadedPath = `${profile.id}/${selectedFriend.id}/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from(FILE_BUCKET).upload(uploadedPath, attachment, {
          cacheControl: '3600',
          contentType: attachment.type || 'application/octet-stream',
          upsert: false,
        });
        if (uploadError) throw uploadError;
      }

      const message = {
        sender_id: profile.id,
        recipient_id: selectedFriend.id,
        body: draft.trim(),
        attachment_path: uploadedPath || null,
        attachment_name: attachment?.name || null,
        attachment_size: attachment?.size || null,
        attachment_type: attachment?.type || null,
      };
      const { data, error } = await supabase
        .from('messages')
        .insert(message)
        .select('id, sender_id, recipient_id, body, attachment_path, attachment_name, attachment_size, attachment_type, created_at')
        .single();
      if (error) {
        if (uploadedPath) {
          const { error: cleanupError } = await supabase.storage.from(FILE_BUCKET).remove([uploadedPath]);
          if (cleanupError) throw new Error(`${error.message}; uploaded file cleanup failed: ${cleanupError.message}`);
        }
        throw error;
      }
      setMessages((current) => addUniqueMessage(current, data));
      setDraft('');
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (error) {
      setActionError(`Could not send message: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment(message) {
    setActionError('');
    try {
      const { data, error } = await supabase.storage
        .from(FILE_BUCKET)
        .createSignedUrl(message.attachment_path, 120, { download: message.attachment_name });
      if (error) throw error;
      const link = document.createElement('a');
      link.href = data.signedUrl;
      link.download = message.attachment_name;
      link.rel = 'noopener';
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      setActionError(`Could not download file: ${error.message}`);
    }
  }

  return (
    <div className="friend-circle-layout">
      <aside className="friend-sidebar glass-panel">
        <div className="friend-sidebar-title">
          <div><Users size={18} /><h2>Friends</h2><span>{friends.length}</span></div>
          <button type="button" className="friend-icon-button" onClick={refreshConnections} aria-label="Refresh friends">
            <Users size={15} />
          </button>
        </div>

        <form className="friend-add-form" onSubmit={searchFriend}>
          <label htmlFor="friend-username-search">Find by username</label>
          <div className="friend-search-row">
            <input
              id="friend-username-search"
              value={usernameQuery}
              onChange={(event) => setUsernameQuery(event.target.value)}
              placeholder="@username"
              maxLength={25}
              autoComplete="off"
            />
            <button type="submit" className="friend-icon-button" disabled={busy} aria-label="Search username">
              <Search size={16} />
            </button>
          </div>
          {searchResult && (
            <div className="friend-search-result">
              <span className="friend-avatar">{searchResult.display_name.slice(0, 1).toUpperCase()}</span>
              <span><strong>{searchResult.display_name}</strong><small>@{searchResult.username}</small></span>
              <button type="button" className="friend-icon-button" onClick={sendFriendRequest} disabled={busy} aria-label="Send friend request">
                <UserPlus size={16} />
              </button>
            </div>
          )}
        </form>

        {incomingRequests.length > 0 && (
          <div className="friend-request-section">
            <h3>Incoming requests <span>{incomingRequests.length}</span></h3>
            {incomingRequests.map((request) => (
              <div className="friend-request-row" key={request.id}>
                <span><strong>{request.sender.display_name}</strong><small>@{request.sender.username}</small></span>
                <button type="button" className="friend-icon-button accept" onClick={() => respondToRequest(request.id, 'accepted')} disabled={busy} aria-label="Accept friend request"><Check size={16} /></button>
                <button type="button" className="friend-icon-button" onClick={() => respondToRequest(request.id, 'declined')} disabled={busy} aria-label="Decline friend request"><X size={16} /></button>
              </div>
            ))}
          </div>
        )}

        {outgoingRequests.length > 0 && (
          <div className="friend-request-section">
            <h3>Sent requests</h3>
            {outgoingRequests.map((request) => (
              <div className="friend-request-row" key={request.id}>
                <span><strong>{request.receiver.display_name}</strong><small>@{request.receiver.username} · pending</small></span>
              </div>
            ))}
          </div>
        )}

        <div className="friend-contact-list" aria-label="Friends list">
          {loadingConnections ? (
            <div className="friend-empty-contacts">Loading friends…</div>
          ) : friends.length === 0 ? (
            <div className="friend-empty-contacts">Search for a friend's username to send a request.</div>
          ) : friends.map((friend) => (
            <button
              type="button"
              className={`friend-contact friend-contact-select ${selectedFriendId === friend.id ? 'active' : ''}`}
              key={friend.id}
              disabled={busy}
              onClick={() => {
                setSelectedFriendId(friend.id);
                setMessages([]);
                setHasOlderMessages(false);
                setLoadingMessages(true);
                setDraft('');
                setAttachment(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
                setActionError('');
              }}
            >
              <span className="friend-avatar">{friend.display_name.slice(0, 1).toUpperCase()}</span>
              <span className="friend-contact-copy"><strong>{friend.display_name}</strong><small>@{friend.username}</small></span>
            </button>
          ))}
        </div>
      </aside>

      <main className="friend-main-column">
        <section className="friend-chat-panel glass-panel">
          {(connectionError || actionError) && (
            <div className="friend-network-alerts">
              {connectionError && <div className="friend-storage-warning" role="alert">{connectionError}</div>}
              {actionError && <div className="friend-storage-warning" role="status">{actionError}</div>}
            </div>
          )}
          {selectedFriend ? (
            <>
              <div className="friend-chat-header">
                <span className="friend-avatar">{selectedFriend.display_name.slice(0, 1).toUpperCase()}</span>
                <div><h2>{selectedFriend.display_name}</h2><small>@{selectedFriend.username}</small></div>
                <span className="friend-local-status">Friend</span>
              </div>
              <div className="friend-message-list" aria-live="polite">
                {loadingMessages ? (
                  <div className="friend-empty-chat">Loading messages…</div>
                ) : messages.length === 0 ? (
                  <div className="friend-empty-chat">
                    <MessageCircle size={28} />
                    <strong>Start chatting with @{selectedFriend.username}</strong>
                    <span>Only you and this accepted friend can read this conversation.</span>
                  </div>
                ) : (
                  <>
                    {hasOlderMessages && (
                      <button type="button" className="friend-load-older" onClick={loadOlderMessages} disabled={loadingOlderMessages}>
                        {loadingOlderMessages ? 'Loading…' : 'Load older messages'}
                      </button>
                    )}
                    {messages.map((message) => (
                  <article className={`friend-message ${message.sender_id === profile.id ? 'own' : ''}`} key={message.id}>
                    {message.body && <p>{message.body}</p>}
                    {message.attachment_path && (
                      <button type="button" className="friend-file-card friend-file-download" onClick={() => downloadAttachment(message)}>
                        <FileText size={18} />
                        <span><strong>{message.attachment_name}</strong><small>{formatFileSize(message.attachment_size || 0)} · Download</small></span>
                        <Download size={15} />
                      </button>
                    )}
                    <time>{new Date(message.created_at).toLocaleString()}</time>
                  </article>
                    ))}
                  </>
                )}
              </div>
              <form className="friend-composer" onSubmit={sendMessage}>
                {attachment && (
                  <div className="friend-attachment-chip">
                    <Paperclip size={14} /> {attachment.name} · {formatFileSize(attachment.size)}
                    <button type="button" onClick={() => { setAttachment(null); if (fileInputRef.current) fileInputRef.current.value = ''; }} aria-label="Remove file"><X size={14} /></button>
                  </div>
                )}
                <div className="friend-composer-row">
                  <label className="friend-attach-button" title="Choose a file up to 20 MB">
                    <Paperclip size={18} />
                    <span className="sr-only">Choose a file</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null;
                        if (file && file.size > MAX_FILE_BYTES) {
                          setActionError('Files must be 20 MB or smaller.');
                          setAttachment(null);
                          event.target.value = '';
                        } else {
                          setActionError('');
                          setAttachment(file);
                        }
                      }}
                    />
                  </label>
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Write a message…"
                    aria-label="Message"
                    rows={2}
                    maxLength={2000}
                  />
                  <button className="btn btn-primary friend-save-button" type="submit" disabled={busy || (!draft.trim() && !attachment)}>
                    <Send size={16} /> {busy ? 'Sending…' : 'Send'}
                  </button>
                </div>
                <small>Messages are stored in Supabase; files are private and limited to 20 MB each.</small>
              </form>
            </>
          ) : (
            <div className="friend-no-selection">
              <Users size={34} />
              <h2>Select a friend</h2>
              <p>Search by username, send a request, and accept requests to start a private chat.</p>
            </div>
          )}
        </section>

        <RemoteScreenSupport />
      </main>
    </div>
  );
}
