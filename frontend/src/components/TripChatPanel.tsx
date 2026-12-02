import React, { useEffect, useRef, useState } from 'react';
import { Lock, MessageSquare, Send } from 'lucide-react';
import { apiRequest } from '../services/api';
import { getTrackingSocket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { Pill, Spinner, btn, cardCls } from './ui';

export interface TripChatMessage {
  id: string;
  trip_id: string;
  sender_id: string;
  sender_role: 'DRIVER' | 'RIDER';
  sender_name: string;
  sender_university_role?: 'STUDENT' | 'FACULTY';
  message: string;
  created_at: string;
}

interface TripChatPanelProps {
  tripId: string;
  isDriver: boolean;
  embedded?: boolean;
}

const DRIVER_QUICK_REPLIES = [
  'On my way now!',
  '5 mins away from your pick-up stop',
  'Arrived at the pick-up point — hazard lights on',
];

const RIDER_QUICK_REPLIES = [
  "I'm already at the pick-up point",
  'Heading down now, 2 mins!',
  'Copy, thank you!',
];

export const TripChatPanel: React.FC<TripChatPanelProps> = ({ tripId, isDriver, embedded = false }) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<TripChatMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setAccessDenied(false);
    setError(null);

    apiRequest<{ messages: TripChatMessage[] }>(`/chat/${tripId}`)
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch((err: Error) => {
        if (!active) return;
        if (err.message.toLowerCase().includes('book a seat') || err.message.includes('403')) {
          setAccessDenied(true);
        } else {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const socket = getTrackingSocket();
    const handleIncoming = (msg: TripChatMessage) => {
      if (msg.trip_id !== tripId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    const handleReconnect = () => {
      if (!active) return;
      apiRequest<{ messages: TripChatMessage[] }>(`/chat/${tripId}`)
        .then((res) => {
          if (active) setMessages(res.messages);
        })
        .catch(() => {});
    };

    socket.on('chat:message', handleIncoming);
    socket.on('connect', handleReconnect);
    return () => {
      active = false;
      socket.off('chat:message', handleIncoming);
      socket.off('connect', handleReconnect);
    };
  }, [tripId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const sendMessage = async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);

    try {
      const res = await apiRequest<{ message: TripChatMessage }>(`/chat/${tripId}`, {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setText('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(text);
  };

  const quickReplies = isDriver ? DRIVER_QUICK_REPLIES : RIDER_QUICK_REPLIES;

  return (
    <section
      className={
        embedded
          ? 'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
          : `${cardCls} flex h-full min-w-0 flex-col overflow-hidden`
      }
    >
      {!embedded && (
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#9E1B22] dark:text-[#E06C75]" />
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-slate-900">
              Trip Chat
            </h3>
          </div>
          <Pill tone="green" live>
            Live
          </Pill>
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 p-8 text-xs text-slate-500">
          <Spinner className="h-4 w-4" /> Loading trip messages...
        </div>
      ) : accessDenied ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-xs text-slate-500">
          <Lock className="h-5 w-5 text-slate-400" />
          <p className="font-semibold text-slate-900">Trip chat is private to confirmed participants</p>
          <p className="max-w-xs leading-relaxed">
            Book a seat on this carpool to message the driver and fellow riders.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between">
          {/* Message Feed */}
          <div
            className={`flex-1 space-y-3 overflow-y-auto bg-paper/40 p-4 sm:p-5 ${
              embedded ? 'min-h-[260px]' : 'max-h-80 min-h-[220px] sm:max-h-[340px]'
            }`}
          >
            {messages.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No messages yet. Coordinate your exact pick-up spot or ETA here.
              </div>
            ) : (
              messages.map((m) => {
                const isMe = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{isMe ? 'You' : m.sender_name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          m.sender_role === 'DRIVER'
                            ? 'bg-[#9E1B22]/15 text-[#9E1B22] dark:bg-[#9E1B22]/30 dark:text-[#F09BA0]'
                            : 'bg-surface-3 text-slate-700'
                        }`}
                      >
                        {m.sender_role === 'DRIVER' ? 'Driver' : 'Rider'}
                      </span>
                      <span className="tabular-nums">
                        {new Date(m.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div
                      className={`max-w-[84%] rounded-[18px] px-4 py-2 text-[14px] leading-snug ${
                        isMe
                          ? 'rounded-br-sm bg-[#9E1B22] text-[#EDE8E0] shadow-sm'
                          : 'rounded-bl-sm border border-slate-200 bg-surface-2 text-slate-900'
                      }`}
                    >
                      {m.message}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick-reply chips */}
          <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto border-t border-slate-200/80 bg-surface px-4 pt-3 sm:flex-wrap">
            {quickReplies.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(chip)}
                className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-surface-2 px-3 py-1.5 text-[12px] font-medium text-slate-600 transition hover:border-[#9E1B22]/50 hover:text-slate-900 active:scale-95"
              >
                {chip}
              </button>
            ))}
          </div>

          {error && <div className="px-4 pt-2 text-xs text-rose-700">{error}</div>}

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 bg-surface p-4 pt-2.5">
            <input
              type="text"
              maxLength={500}
              aria-label={isDriver ? 'Message riders' : 'Message driver'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={isDriver ? 'Message riders...' : 'Message driver...'}
              className="min-w-0 flex-1 rounded-full border border-slate-300 bg-surface-2 px-4 py-2.5 text-base text-slate-900 placeholder:text-slate-400 transition focus:border-[#9E1B22] focus:outline-none focus:ring-2 focus:ring-[#9E1B22]/25 sm:text-[13px]"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className={`${btn('primary', 'sm')} min-h-[44px] shrink-0`}
            >
              {sending ? <Spinner className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
              Send
            </button>
          </form>
        </div>
      )}
    </section>
  );
};
