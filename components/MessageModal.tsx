import React, { useState, useEffect } from 'react';
import { Product } from '../types';

interface MessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product;
  onSendMessage: (message: string) => void;
}

const QUICK_MESSAGES = [
  'Is this still available?',
  "What's your last price?",
  'Can you deliver?',
  'Can I see more photos?',
];

export const MessageModal: React.FC<MessageModalProps> = ({ isOpen, onClose, product, onSendMessage }) => {
  const [message, setMessage] = useState(`Hi, is "${product.title}" still available?`);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMessage(`Hi, is "${product.title}" still available?`);
      setError('');
    }
  }, [isOpen, product.id, product.title]);

  if (!isOpen) return null;

  const handleSend = () => {
    if (message.trim() === '') {
      setError('Please enter a message.');
      return;
    }
    onSendMessage(message.trim());
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-[55] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}
    >
      <div
        className="bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto border border-gray-100 dark:border-gray-800"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 h-13 py-3 border-b border-gray-100 dark:border-gray-800">
          <h2 className="text-[16px] font-bold text-gray-900 dark:text-white">Message seller</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Product strip */}
        <div className="flex items-center gap-3 px-4 py-3 bg-[#F5F7FF] dark:bg-indigo-900/10">
          <div className="w-12 h-12 rounded-lg overflow-hidden bg-white dark:bg-gray-800 flex-shrink-0 border border-gray-100 dark:border-gray-700">
            {product.images?.[0]
              ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
              : <div className="w-full h-full flex items-center justify-center text-gray-300 text-lg">📦</div>}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-gray-900 dark:text-white truncate">{product.title}</p>
            <p className="text-[14px] font-bold text-[#4338CA] leading-tight">₦ {product.price.toLocaleString()}</p>
          </div>
        </div>

        <div className="px-4 py-3.5 space-y-3">
          {/* Quick messages */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_MESSAGES.map(q => (
              <button
                key={q}
                type="button"
                onClick={() => { setMessage(q); setError(''); }}
                className="text-[11.5px] font-medium text-[#4338CA] bg-[#EEF2FF] dark:bg-indigo-900/20 hover:bg-[#E0E7FF] px-2.5 py-1.5 rounded-full transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="message" className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wide mb-1.5">
              Your message
            </label>
            <textarea
              id="message"
              rows={4}
              autoFocus
              className="block w-full px-3.5 py-2.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-[14px] text-gray-900 dark:text-gray-100 leading-relaxed focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA] resize-none"
              value={message}
              onChange={(e) => { setMessage(e.target.value); setError(''); }}
            />
            {error && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
          </div>

          <button
            onClick={handleSend}
            className="w-full h-11 flex items-center justify-center gap-2 bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold text-[14px] rounded-xl transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" /></svg>
            Send message
          </button>
          <p className="text-center text-[11px] text-gray-400">
            Never pay in advance outside <span className="font-semibold text-[#4338CA]">Safe Deal</span>.
          </p>
        </div>
      </div>
    </div>
  );
};
