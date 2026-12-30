import React, { useState, useRef, useEffect, useMemo } from 'react';
import { MessageThread, User, Product } from '../types';
import { supabase } from '../services/supabase_client';

interface ChatViewProps {
  thread: MessageThread;
  currentUser: User;
  participant: User;
  product?: Product | null;
  onClose: () => void;
  onSendMessage: (text: string) => void;
  onNewMessage: (message: any) => void;
  onOpenProduct?: (product: Product) => void;
}

const QUICK_REPLIES = [
  'Is this still available?',
  "What's your last price?",
  'Can you deliver to me?',
  'Can I see more photos?',
];

const formatTime = (ts: number) => {
  try {
    return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
};

const dayLabel = (ts: number) => {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const ChatView: React.FC<ChatViewProps> = ({
  thread,
  currentUser,
  participant,
  product,
  onClose,
  onSendMessage,
  onNewMessage,
  onOpenProduct,
}) => {
  const [message, setMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const onNewMessageRef = useRef(onNewMessage);
  useEffect(() => { onNewMessageRef.current = onNewMessage; }, [onNewMessage]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [thread.messages.length]);

  // Real-time subscription for new messages
  useEffect(() => {
    const channel = supabase
      .channel(`thread-${thread.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `thread_id=eq.${thread.id}`,
        },
        (payload) => {
          const newMsg = payload.new as any;
          if (newMsg.sender_id !== currentUser.id) {
            onNewMessageRef.current({
              id: newMsg.id,
              senderId: newMsg.sender_id,
              text: newMsg.text,
              timestamp: newMsg.timestamp,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [thread.id, currentUser.id]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setMessage('');
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    send(message);
  };

  // Precompute day separators
  const items = useMemo(() => {
    const out: { msg: MessageThread['messages'][number]; showDay: boolean }[] = [];
    let prevDay = '';
    for (const msg of thread.messages) {
      const day = new Date(msg.timestamp).toDateString();
      out.push({ msg, showDay: day !== prevDay });
      prevDay = day;
    }
    return out;
  }, [thread.messages]);

  return (
    <div
      className="fixed inset-0 z-50 md:z-auto md:static flex flex-col bg-[#F4F2ED] dark:bg-gray-950 md:h-[calc(100dvh-56px)]"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}
    >
      {/* ── Green header ── */}
      <header className="flex-shrink-0 bg-[#4338CA] text-white">
        <div className="max-w-3xl mx-auto flex items-center gap-2 h-14 px-2">
          <button
            onClick={onClose}
            aria-label="Back to messages"
            className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.3} stroke="currentColor" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
          </button>
          <img
            src={participant.profilePicture}
            alt={participant.name}
            className="w-9 h-9 rounded-full object-cover ring-2 ring-white/40 flex-shrink-0 bg-white"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h2 className="font-bold text-[15px] truncate leading-tight">{participant.name}</h2>
              {participant.isVerified && (
                <svg className="w-3.5 h-3.5 text-white flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                  <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
                </svg>
              )}
            </div>
            <p className="text-[11px] text-indigo-100 truncate">@{participant.username} · Safe Deal protected</p>
          </div>
        </div>
      </header>

      {/* ── Product context strip ── */}
      {product && (
        <div className="flex-shrink-0 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800">
          <div className="max-w-3xl mx-auto flex items-center gap-2.5 px-3 py-2">
            <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0">
              {product.images?.[0]
                ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
                : <div className="w-full h-full flex items-center justify-center text-gray-300 text-lg">📦</div>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-gray-900 dark:text-white truncate">{product.title}</p>
              <p className="text-[13px] font-bold text-[#4338CA] leading-tight">₦ {product.price.toLocaleString()}</p>
            </div>
            {onOpenProduct && (
              <button
                onClick={() => onOpenProduct(product)}
                className="flex-shrink-0 text-[11.5px] font-semibold text-[#4338CA] border border-[#4338CA]/30 px-2.5 py-1 rounded-full hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
              >
                View listing
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Messages ── */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-3.5 py-4 flex flex-col gap-2">
          {items.length === 0 && (
            <div className="text-center text-xs text-gray-400 py-10">
              Say hello to {participant.name.split(' ')[0]} — ask if the item is still available.
            </div>
          )}
          {items.map(({ msg, showDay }) => {
            const mine = msg.senderId === currentUser.id;
            return (
              <React.Fragment key={msg.id}>
                {showDay && (
                  <div className="flex justify-center my-1.5">
                    <span className="text-[10.5px] font-medium text-gray-500 bg-white/80 dark:bg-gray-800 px-2.5 py-0.5 rounded-full shadow-sm">
                      {dayLabel(msg.timestamp)}
                    </span>
                  </div>
                )}
                <div className={`flex flex-col max-w-[82%] sm:max-w-[70%] ${mine ? 'self-end items-end' : 'self-start items-start'}`}>
                  <div
                    className={`px-3.5 py-2 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap shadow-sm ${
                      mine
                        ? 'bg-[#4338CA] text-white rounded-2xl rounded-br-md'
                        : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 rounded-2xl rounded-bl-md border border-gray-100 dark:border-gray-700'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="mt-0.5 px-1 text-[10px] text-gray-400">{formatTime(msg.timestamp)}</span>
                </div>
              </React.Fragment>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
      </main>

      {/* ── Quick replies + input ── */}
      <footer className="flex-shrink-0 bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800">
        <div className="max-w-3xl mx-auto">
          <div className="flex gap-2 overflow-x-auto px-3 pt-2.5 pb-1" style={{ scrollbarWidth: 'none' }}>
            {QUICK_REPLIES.map(q => (
              <button
                key={q}
                onClick={() => send(q)}
                className="flex-shrink-0 text-[12px] font-medium text-[#4338CA] bg-[#EEF2FF] dark:bg-indigo-900/20 hover:bg-[#E0E7FF] px-3 py-1.5 rounded-full transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
          <form onSubmit={handleSend} className="flex items-center gap-2 px-2.5 py-2">
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message..."
              aria-label="Message"
              className="flex-1 min-w-0 h-11 px-4 text-[14px] text-gray-800 dark:text-gray-100 bg-gray-100 dark:bg-gray-800 border border-transparent rounded-full focus:outline-none focus:border-[#4338CA] focus:bg-white dark:focus:bg-gray-900 transition-colors"
            />
            <button
              type="submit"
              disabled={!message.trim()}
              aria-label="Send message"
              className="w-11 h-11 flex items-center justify-center bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-full transition-colors flex-shrink-0"
            >
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
              </svg>
            </button>
          </form>
        </div>
      </footer>
    </div>
  );
};
