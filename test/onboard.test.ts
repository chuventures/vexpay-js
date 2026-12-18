import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onboard, type OnboardHandle } from '../src/index';

const ORIGIN = 'https://pay.vexpay.app';
const LINK = `${ORIGIN}/onboard/3f1c2a9e-1111-4222-8333-944455556666.${'s'.repeat(32)}`;

function post(source: unknown, data: unknown, origin = ORIGIN) {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));
}

/** Gives the modal's iframe a fake contentWindow we can post "from". */
function frameWindow() {
  const iframe = document.querySelector('iframe')!;
  const win = { postMessage: vi.fn() };
  Object.defineProperty(iframe, 'contentWindow', { value: win, configurable: true });
  return { iframe, win };
}

let handle: OnboardHandle | undefined;
const originalWidth = window.innerWidth;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
});
afterEach(() => {
  handle?.close();
  handle = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true });
});

describe('onboard() link validation', () => {
  it.each([
    '',
    'not a url',
    'http://pay.vexpay.app/onboard/abc.def', // plain http outside localhost
    'https://pay.vexpay.app/pay/abc', // not an onboarding path
    'https://pay.vexpay.app/onboard/', // no token
    'javascript:alert(1)',
  ])('refuses %j', (link) => {
    expect(() => onboard({ link })).toThrow(/onboarding link is missing or malformed/);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('refuses a non-string link', () => {
    expect(() => onboard({ link: undefined as unknown as string })).toThrow(/malformed/);
  });

  it('accepts https links and http://localhost for development', () => {
    handle = onboard({ link: LINK });
    expect(document.querySelector('iframe')!.src).toBe(LINK);
    handle.close();
    handle = onboard({ link: 'http://localhost:3011/onboard/abc.def' });
    expect(document.querySelector('iframe')!.src).toBe('http://localhost:3011/onboard/abc.def');
  });
});

describe('onboard() on desktop', () => {
  it('opens a modal iframe with camera and microphone allowed', () => {
    handle = onboard({ link: LINK });
    expect(handle.mode).toBe('modal');
    const iframe = document.querySelector('iframe')!;
    expect(iframe.getAttribute('allow')).toBe('camera; microphone');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('relays statuses and calls onComplete once', () => {
    const onEvent = vi.fn();
    const onComplete = vi.fn();
    handle = onboard({ link: LINK, onEvent, onComplete });
    const { win } = frameWindow();

    post(win, { type: 'vexpay:onboard', status: 'ready' });
    post(win, { type: 'vexpay:onboard', status: 'in_progress' });
    post(win, { type: 'vexpay:onboard', status: 'submitted' });
    post(win, { type: 'vexpay:onboard', status: 'approved' });
    post(win, { type: 'vexpay:onboard', status: 'bogus' });

    expect(onEvent.mock.calls.map((c) => c[0])).toEqual(['ready', 'in_progress', 'submitted', 'approved']);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('submitted');
  });

  it('ignores messages from a foreign origin or another window', () => {
    const onEvent = vi.fn();
    const onComplete = vi.fn();
    handle = onboard({ link: LINK, onEvent, onComplete });
    const { win } = frameWindow();

    post(win, { type: 'vexpay:onboard', status: 'submitted' }, 'https://evil.example');
    post({ postMessage: vi.fn() }, { type: 'vexpay:onboard', status: 'submitted' });
    post(win, { type: 'other:onboard', status: 'submitted' });

    expect(onEvent).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('calls onClose when the user closes the dialog, not on handle.close()', () => {
    const onClose = vi.fn();
    handle = onboard({ link: LINK, onClose });
    document.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('iframe')).toBeNull();

    const onClose2 = vi.fn();
    handle = onboard({ link: LINK, onClose: onClose2 });
    handle.close();
    expect(onClose2).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('stops listening after close', () => {
    const onEvent = vi.fn();
    handle = onboard({ link: LINK, onEvent });
    const { win } = frameWindow();
    handle.close();
    post(win, { type: 'vexpay:onboard', status: 'ready' });
    expect(onEvent).not.toHaveBeenCalled();
  });
});

describe('onboard() popup fallback', () => {
  function fakePopup() {
    const popup = { closed: false, close: vi.fn(() => (popup.closed = true)) };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    return { popup, open };
  }

  it('opens a new window on narrow screens and listens to it', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const { popup, open } = fakePopup();
    const onComplete = vi.fn();
    handle = onboard({ link: LINK, onComplete });

    expect(handle.mode).toBe('popup');
    expect(open).toHaveBeenCalledWith(LINK, '_blank');
    expect(document.querySelector('iframe')).toBeNull();

    post(popup, { type: 'vexpay:onboard', status: 'approved' }, 'https://evil.example');
    expect(onComplete).not.toHaveBeenCalled();
    post(popup, { type: 'vexpay:onboard', status: 'approved' });
    expect(onComplete).toHaveBeenCalledWith('approved');
  });

  it('opens a new window inside in-app browsers', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Instagram 300.0');
    const { open } = fakePopup();
    handle = onboard({ link: LINK });
    expect(open).toHaveBeenCalled();
    expect(handle.mode).toBe('popup');
  });

  it('calls onClose once the opened window is closed', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    const { popup } = fakePopup();
    const onClose = vi.fn();
    handle = onboard({ link: LINK, onClose });
    popup.closed = true;
    vi.advanceTimersByTime(600);
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('falls back to the dialog when the new window is blocked', () => {
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    vi.spyOn(window, 'open').mockReturnValue(null);
    handle = onboard({ link: LINK });
    expect(handle.mode).toBe('modal');
    expect(document.querySelector('iframe')).not.toBeNull();
  });
});
