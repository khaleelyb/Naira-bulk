declare module 'vite';
declare module '@vitejs/plugin-react';

interface ImportMetaEnv {
  readonly [key: string]: string | undefined;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_PAYSTACK_PUBLIC_KEY?: string;
  /** Deep link to the Telegram Mini App, e.g. https://t.me/NairaBulkBot/app */
  readonly VITE_TELEGRAM_MINI_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
