import React, { useEffect, useRef, useState } from 'react';
import { copyToClipboard, telegramShareUrl, whatsappShareUrl } from '../utils/share';

interface ShareButtonsProps {
  /** Website link used for native share, WhatsApp and Copy link. */
  url: string;
  /** Optional Telegram Mini App link used only by the Telegram button. */
  telegramUrl?: string;
  text: string;
  title?: string;
  className?: string;
}

const buttonClass =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 text-xs font-semibold hover:border-[#4338CA] hover:text-[#4338CA] dark:hover:text-indigo-300 transition-colors';

export const ShareButtons: React.FC<ShareButtonsProps> = ({ url, telegramUrl, text, title, className = '' }) => {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => () => {
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
  }, []);

  const showCopied = () => {
    setCopied(true);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({ title: title || 'NairaBulk', text, url });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    if (await copyToClipboard(url)) showCopied();
  };

  const handleCopy = async () => {
    if (await copyToClipboard(url)) showCopied();
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {canNativeShare && (
        <button type="button" onClick={handleNativeShare} className={buttonClass} aria-label="Share">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z" />
          </svg>
          Share
        </button>
      )}
      <a
        href={whatsappShareUrl(url, text)}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on WhatsApp"
      >
        <svg className="w-4 h-4 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
        </svg>
        WhatsApp
      </a>
      <a
        href={telegramShareUrl(telegramUrl || url, text)}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass}
        aria-label="Share on Telegram"
      >
        <svg className="w-4 h-4 text-[#229ED9]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M21.7 4.35a1.2 1.2 0 0 0-1.28-.2L3.2 10.9c-.82.32-.8 1.48.02 1.78l4.4 1.62 1.68 5.23c.24.75 1.2.97 1.75.4l2.47-2.56 4.42 3.25c.62.45 1.5.12 1.67-.63l3.03-14.4a1.2 1.2 0 0 0-.94-1.24ZM9.1 13.82l8.6-6.02-6.8 7.3-.27 2.45-1.53-3.73Z" />
        </svg>
        Telegram
      </a>
      <button type="button" onClick={handleCopy} className={buttonClass} aria-label="Copy link">
        {copied ? (
          <svg className="w-4 h-4 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
          </svg>
        )}
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
};
