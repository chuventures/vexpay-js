# @vexpay/js

## 0.4.0

### Minor Changes

- New `onboard({ link, onEvent, onComplete, onClose })` (also `window.VexPay.onboard` in the `<script>` build) for partners: opens a seller's onboarding link from `POST /v1/partner/sellers` (or `/v1/partner/sellers/:id/onboarding-link`) so the seller accepts the terms, verifies their identity and confirms their payout account on VEX Pay's page; nothing they enter reaches your page. On desktop it opens a dialog (camera and microphone allowed); on screens under 640px, touch-only devices and in-app browsers it opens a new window, falling back to the dialog when the window is blocked. Events (`ready`, `in_progress`, `submitted`, `approved`) are accepted only from the link's own origin and are advisory: rely on the `seller.*` webhooks for the seller's real state. The link must be `https://…/onboard/…`; anything else throws.
- Package homepage now https://vexpay.app/desarrolladores; the README links the docs (https://docs.vexpay.app/browser-checkout).
- Includes 0.3.1's metadata change (VEX Pay as author, docs links): the `sdk-js@0.3.1` tag exists but was never published to npm.

## 0.3.1

### Patch Changes

- Package metadata: the npm homepage now points at the VEX Pay developer docs (https://docs.vexpay.app/browser-checkout) and the package lists VEX Pay (https://vexpay.app) as its author. No code changes.

## 0.3.0

### Minor Changes

- The default `checkoutOrigin` is now `https://pay.vexpay.app`. Checkouts embedded with earlier versions keep loading from `https://pay.vexwallet.co`, and passing `checkoutOrigin: 'https://pay.vexwallet.co'` explicitly still works.
