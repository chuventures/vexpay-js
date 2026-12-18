import { FRAME_SANDBOX, PREFIX, listenToFrame } from './frame';

/** Steps the onboarding page reports, in order. */
export type OnboardStatus = 'ready' | 'in_progress' | 'submitted' | 'approved';

const STATUSES: readonly OnboardStatus[] = ['ready', 'in_progress', 'submitted', 'approved'];
const NARROW_SCREEN_PX = 640;
const POPUP_POLL_MS = 500;
// Webviews inside social and chat apps: camera access in an iframe is unreliable there.
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|TikTok|musical_ly|BytedanceWebview|WhatsApp/i;

export interface OnboardOptions {
  /** The onboarding link from `POST /v1/partner/sellers` or `POST /v1/partner/sellers/:id/onboarding-link`. */
  link: string;
  /** Called once, when the seller submits (`submitted`) or is approved (`approved`). Confirm with the `seller.*` webhooks. */
  onComplete?: (status: Extract<OnboardStatus, 'submitted' | 'approved'>) => void;
  /** Called when the seller closes the window or the dialog. Not called by `handle.close()`. */
  onClose?: () => void;
  /** Called for every status the page reports. */
  onEvent?: (status: OnboardStatus) => void;
}

export interface OnboardHandle {
  /** `'modal'` on desktop, `'popup'` on phones, touch-only devices and in-app browsers. */
  readonly mode: 'modal' | 'popup';
  /** Close the dialog or the window and stop listening. Does not call `onClose`. */
  close(): void;
}

/** Throws unless `link` is an https URL (or http://localhost) whose path starts with `/onboard/`. */
export function parseOnboardLink(link: unknown): URL {
  let url: URL | null = null;
  try {
    url = typeof link === 'string' ? new URL(link) : null;
  } catch {
    url = null;
  }
  const local = url?.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!url || !(url.protocol === 'https:' || local) || !/^\/onboard\/[^/]+/.test(url.pathname)) {
    throw new Error(
      'VexPay: onboarding link is missing or malformed. Pass onboardingLink.url from POST /v1/partner/sellers.',
    );
  }
  return url;
}

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/** Phones, touch-only devices and in-app browsers get a new window instead of a dialog. */
export function shouldUsePopup(): boolean {
  if (window.innerWidth < NARROW_SCREEN_PX) return true;
  if (matches('(pointer: coarse)') && !matches('(any-pointer: fine)')) return true;
  return IN_APP_BROWSER.test(navigator.userAgent || '');
}

function openModal(url: string, onUserClose: () => void): { frame: HTMLIFrameElement; remove: () => void } {
  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'VEX Pay seller onboarding');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483646;background:rgba(15,15,25,.6);display:flex;align-items:center;justify-content:center;padding:16px;';

  const box = document.createElement('div');
  box.style.cssText =
    'position:relative;width:100%;max-width:520px;height:min(760px,100%);background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3);';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.textContent = '×';
  closeButton.style.cssText =
    'position:absolute;top:8px;right:8px;z-index:1;width:36px;height:36px;border:0;border-radius:18px;background:rgba(0,0,0,.06);font:24px/36px sans-serif;cursor:pointer;color:#222;';

  const frame = document.createElement('iframe');
  frame.src = url;
  frame.title = 'VEX Pay seller onboarding';
  frame.allow = 'camera; microphone';
  frame.setAttribute('sandbox', FRAME_SANDBOX);
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block;';

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onUserClose();
  };
  closeButton.addEventListener('click', onUserClose);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) onUserClose();
  });
  document.addEventListener('keydown', onKey);

  box.append(closeButton, frame);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  return {
    frame,
    remove: () => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    },
  };
}

/**
 * Open the VEX Pay onboarding for a partner's seller: a dialog on desktop, a new window
 * on phones, touch-only devices and in-app browsers. Call it from a click handler so the
 * new window isn't blocked.
 */
export function onboard(options: OnboardOptions): OnboardHandle {
  const url = parseOnboardLink(options.link);
  const origin = url.origin;
  const href = url.toString();
  let closed = false;
  let completed = false;
  let teardown: () => void = () => undefined;

  const finish = (byUser: boolean) => {
    if (closed) return;
    closed = true;
    teardown();
    if (byUser) options.onClose?.();
  };

  const onStatus = (status: OnboardStatus) => {
    options.onEvent?.(status);
    if ((status === 'submitted' || status === 'approved') && !completed) {
      completed = true;
      options.onComplete?.(status);
    }
  };

  const listen = (source: () => Window | null | undefined) =>
    listenToFrame(origin, source, (data) => {
      if (closed || data.type !== `${PREFIX}onboard`) return;
      const status = data.status as OnboardStatus;
      if (STATUSES.includes(status)) onStatus(status);
    });

  let mode: 'modal' | 'popup' = 'modal';
  const win = shouldUsePopup() ? window.open(href, '_blank') : null;

  if (win) {
    mode = 'popup';
    const stop = listen(() => win);
    const timer = setInterval(() => {
      if (win.closed) finish(true);
    }, POPUP_POLL_MS);
    teardown = () => {
      stop();
      clearInterval(timer);
      if (!win.closed) win.close();
    };
  } else {
    // Desktop, or the new window was blocked: show the dialog.
    const modal = openModal(href, () => finish(true));
    const stop = listen(() => modal.frame.contentWindow);
    teardown = () => {
      stop();
      modal.remove();
    };
  }

  return {
    mode,
    close: () => finish(false),
  };
}
