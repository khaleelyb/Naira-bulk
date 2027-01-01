// Lightweight PWA install helper. The install link stays hidden unless the
// browser explicitly offers installation (beforeinstallprompt).

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

const isStandalone = (): boolean => {
  if (typeof window === 'undefined') return true;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true
  );
};

const emit = () => {
  const available = canInstallPwa();
  listeners.forEach(listener => listener(available));
};

export const canInstallPwa = (): boolean => !!deferredPrompt && !isStandalone();

export const subscribePwaInstall = (listener: (available: boolean) => void): (() => void) => {
  listeners.add(listener);
  listener(canInstallPwa());
  return () => { listeners.delete(listener); };
};

export const promptInstallPwa = async (): Promise<boolean> => {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return false;
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      deferredPrompt = null;
      emit();
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit();
  });
}

export const registerServiceWorker = (): void => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* PWA is optional */ });
  });
};
