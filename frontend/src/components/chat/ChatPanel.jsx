import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';
import Skeleton from '../ui/Skeleton.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import { loadChat, sendChat, clearSendError } from '../../store/chatSlice.js';

const MAX_LENGTH = 280;

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function ChatMessage({ message, isMine }) {
  return (
    <li className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
      <span className="mb-0.5 text-[11px] text-slate-400">
        {isMine ? 'You' : message.name} · {formatTime(message.createdAt)}
      </span>
      <p
        className={`max-w-[85%] break-words rounded-2xl px-3 py-2 text-sm ${
          isMine ? 'rounded-br-sm bg-emerald-500 text-slate-950' : 'rounded-bl-sm bg-slate-800'
        }`}
      >
        {message.text}
      </p>
    </li>
  );
}

// Seconds left until the rate limit resets (429).
function useCooldown(sendError) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const dispatch = useDispatch();

  useEffect(() => {
    if (sendError?.status !== 429) return undefined;
    const until = Date.now() + (sendError.retryAfter || 10) * 1000;
    const update = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) dispatch(clearSendError());
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [sendError, dispatch]);

  return sendError?.status === 429 ? secondsLeft : 0;
}

function ChatInput({ matchId }) {
  const dispatch = useDispatch();
  const { sending, sendError } = useSelector((state) => state.chat);
  const [text, setText] = useState('');
  const cooldown = useCooldown(sendError);

  async function onSubmit(e) {
    e.preventDefault();
    if (!text.trim() || sending || cooldown) return;
    const result = await dispatch(sendChat({ matchId, text }));
    if (sendChat.fulfilled.match(result)) setText(''); // keep the text on error so it can be edited
  }

  return (
    <form onSubmit={onSubmit} className="border-t border-slate-800 p-3">
      {sendError?.status === 429 && (
        <p role="alert" className="mb-2 rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          ⏳ Slow down: 5 messages per 10 seconds. You can send again in {cooldown}s.
        </p>
      )}
      {sendError?.status === 422 && (
        <p role="alert" className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          🚫 {sendError.message} Please keep it friendly.
        </p>
      )}
      {sendError && ![429, 422].includes(sendError.status) && (
        <p role="alert" className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {sendError.message}
        </p>
      )}

      <div className="flex gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Message
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (sendError?.status === 422) dispatch(clearSendError());
          }}
          maxLength={MAX_LENGTH}
          placeholder={cooldown ? `Wait ${cooldown}s…` : 'Say something…'}
          disabled={cooldown > 0}
          aria-describedby="chat-count"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending || cooldown > 0}
          className="rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p id="chat-count" className="mt-1 text-right text-[11px] text-slate-400">
        {text.length}/{MAX_LENGTH}
      </p>
    </form>
  );
}

export default function ChatPanel({ matchId }) {
  const dispatch = useDispatch();
  const location = useLocation();
  const user = useSelector((state) => state.auth.user);
  const { messages, status } = useSelector((state) => state.chat);
  const listRef = useRef(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (status === 'idle') dispatch(loadChat(matchId));
  }, [status, dispatch, matchId]);

  // Auto-scroll to new messages, unless the reader scrolled up to read older ones.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, status]);

  function onScroll() {
    const el = listRef.current;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  return (
    <section aria-labelledby="chat-title" className="flex flex-col overflow-hidden rounded-xl border border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <h2 id="chat-title" className="font-semibold">Fan chat</h2>
        <span className="text-xs text-slate-400">Be kind · AI moderated</span>
      </div>

      <div ref={listRef} onScroll={onScroll} className="h-[50vh] overflow-y-auto px-3 py-3 lg:h-[420px]">
        {(status === 'idle' || status === 'loading') && (
          <div className="space-y-3" aria-busy="true">
            <span className="sr-only" role="status">Loading chat…</span>
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="ml-auto h-8 w-1/2" />
            <Skeleton className="h-8 w-3/5" />
          </div>
        )}

        {status === 'error' && <ErrorState message="Couldn't load chat." onRetry={() => dispatch(loadChat(matchId))} />}

        {status === 'success' && messages.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">No messages yet. Say hi! 👋</p>
        )}

        {status === 'success' && messages.length > 0 && (
          // role="log": screen readers read new messages politely as they arrive.
          <ol role="log" aria-label="Chat messages" className="space-y-3">
            {messages.map((m) => (
              <ChatMessage key={m.id} message={m} isMine={user && m.userId === user.id} />
            ))}
          </ol>
        )}
      </div>

      {user ? (
        <ChatInput matchId={matchId} />
      ) : (
        <p className="border-t border-slate-800 p-3 text-center text-sm text-slate-400">
          <Link to="/login" state={{ from: location.pathname }} className="font-medium text-emerald-400 hover:underline">
            Log in
          </Link>{' '}
          to join the chat.
        </p>
      )}
    </section>
  );
}
