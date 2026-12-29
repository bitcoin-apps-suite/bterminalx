/** Putting bTerminalX in the Dock. static/early.js keeps the browser's one offer until somebody presses Install. */
const page = window as unknown as { installOffer?: { prompt(): Promise<unknown>; userChoice: Promise<unknown> } | null; installed?: boolean };
export const isApp = () => !!page.installed || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** The first time it opens as an app: a wide, low window. After that the browser remembers whatever size you choose. */
export function firstSize() {
  try {
    if (!isApp() || localStorage.getItem('bterminalx-sized') || screen.availWidth < 1100) return;
    localStorage.setItem('bterminalx-sized', '1');
    const w = Math.min(1500, screen.availWidth - 40), h = Math.min(780, screen.availHeight - 40);
    resizeTo(w, h);
    const left = (screen as { availLeft?: number }).availLeft ?? 0, top = (screen as { availTop?: number }).availTop ?? 0;
    moveTo(left + (screen.availWidth - w) / 2, top + (screen.availHeight - h) / 2);
  } catch { /* the browser decides */ }
}

/** Null when the browser took care of it; otherwise how to do it by hand. */
export async function install(): Promise<string | null> {
  const offer = page.installOffer;
  if (offer) {
    page.installOffer = null; // an offer works once
    await offer.prompt();
    await offer.userChoice;
    return null;
  }
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Tap Share, then Add to Home Screen.';
  if (/Android/.test(ua)) return 'Open the browser’s menu, then choose Install app or Add to Home screen.';
  if (/Firefox/.test(ua)) return 'Firefox can’t install web apps on every computer. Open this page in Chrome or Edge to install it.';
  if (/Edg\//.test(ua)) return 'Open the browser’s menu, then Apps, then Install this site as an app.';
  if (/Chrome\//.test(ua)) return 'Open Chrome’s menu (⋮), then Cast, Save and Share, then Install page as app. If bTerminalX is already installed, open it from your apps.';
  return 'In Safari, open the File menu, then choose Add to Dock.';
}
