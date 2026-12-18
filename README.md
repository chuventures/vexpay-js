# VEX Pay.js

Embed [VEX Pay](https://vexpay.app)'s hosted checkout on your own website. Buyers pay with Pago Móvil C2P or card inside a VEX Pay iframe; card numbers, bank codes and OTPs never touch your page — you only receive ids and status codes.

- Zero dependencies, under 10 kB gzipped
- ESM, CommonJS and a `<script>` build (`window.VexPay`)
- Typed events: `ready`, `completed`, `failed`, `expired`, `error`

Docs: [docs.vexpay.app/browser-checkout](https://docs.vexpay.app/browser-checkout) · Developers: [vexpay.app/desarrolladores](https://vexpay.app/desarrolladores)

## Install

```sh
npm install @vexpay/js
```

Or from a CDN:

```html
<script src="https://cdn.jsdelivr.net/npm/@vexpay/js@0.4.0/dist/vexpay.global.js"></script>
```

## How it works

1. **Server:** create a checkout session with your secret API key (e.g. with [`@vexpay/node`](https://www.npmjs.com/package/@vexpay/node)), listing the site origins allowed to embed it.
2. **Browser:** pass the session's `clientSecret` to `VexPay.checkout()` and mount it.
3. **Server:** fulfil the order only after confirming the payment — via the `payment.*` webhook or by retrieving the session.

```js
// server.js
const session = await vexpay.checkout.sessions.create({
  amountUsd: 25,
  reference: 'order-1042',
  allowedOrigins: ['https://shop.example'],
});
// Send session.clientSecret to the browser. Never log or store it.
```

## Embed the checkout

```html
<div id="vexpay-checkout"></div>
```

```js
import { checkout } from '@vexpay/js';

const pay = checkout({ clientSecret }).mount('#vexpay-checkout');

pay.on('ready', ({ sessionId }) => {
  // The checkout loaded and accepted this page.
});

pay.on('completed', ({ sessionId, paymentId }) => {
  // Advisory: confirm on your server before fulfilling.
  window.location.assign(`/orders/confirm?session=${sessionId}`);
});

pay.on('failed', ({ code }) => {
  // The buyer can retry until the session expires.
});

pay.on('expired', () => {
  // Create a new session.
});

pay.on('error', ({ code, message }) => {
  // origin_not_allowed | invalid_client_secret | mount_target_not_found | …
  console.error(code, message);
});
```

With the `<script>` build, the same API lives on `window.VexPay`:

```html
<script>
  VexPay.checkout({ clientSecret: '{{ client_secret }}' }).mount('#vexpay-checkout');
</script>
```

`on()` returns an unsubscribe function; `off(event, handler)` also works. Call `unmount()` to remove the checkout and stop listening.

## Onboard a seller (partners)

Partners that sign up sellers through `POST /v1/partner/sellers` get an `onboardingLink.url`. Open it with `onboard()` and the seller accepts the terms, verifies their identity and confirms their payout account on VEX Pay's page; nothing they enter reaches your page.

```js
import { onboard } from '@vexpay/js';

button.addEventListener('click', () => {
  const handle = onboard({
    link: seller.onboardingLink.url, // from POST /v1/partner/sellers or /v1/partner/sellers/:id/onboarding-link
    onEvent: (status) => console.log(status), // 'ready' | 'in_progress' | 'submitted' | 'approved'
    onComplete: (status) => handle.close(), // once, on 'submitted' or 'approved'
    onClose: () => console.log('seller closed onboarding'),
  });
});
```

- On desktop it opens a dialog with the page (camera and microphone allowed). On screens under 640px, touch-only devices and in-app browsers (Instagram, Facebook, TikTok, WhatsApp) it opens a new window instead; call `onboard()` from a click so the window isn't blocked. A blocked window falls back to the dialog.
- Only messages from the link's own origin are accepted. `onClose` runs when the seller closes the dialog or the window, not when you call `handle.close()`.
- The link must be `https://…/onboard/…`; anything else throws. Events are advisory: rely on the `seller.*` webhooks for the seller's real state.

## Redirect instead of embedding

```js
import { redirectToCheckout } from '@vexpay/js';

redirectToCheckout({ clientSecret });
```

Sends the buyer to the hosted checkout page. No `allowedOrigins` needed.

## USDT

When USDT is enabled on your VEX Pay account, sessions can offer it (`methods: ['usdt']`, or the default of every method you accept). The buyer picks a network and sends USDT to the address shown; the embedded checkout keeps polling and emits `completed` once the transfer is confirmed, which can take a few minutes. Confirm on your server before fulfilling, and don't fulfil when the `payment.completed` webhook has `underpaid: true`.

## Testing card payments

Checkouts created with a test API key show a "Tarjetas de prueba" list in the card form. Picking a card fills the form, and each card returns a fixed outcome (approval, a bank decline, a chargeback) without charging anything. Full list: [test cards](https://docs.vexpay.app/vpos#test-card).

## Options

| Option | Default | |
|---|---|---|
| `clientSecret` | — | From `POST /v1/checkout/sessions`. Required. |
| `checkoutOrigin` | `https://pay.vexpay.app` | Where the hosted checkout lives. |
| `readyTimeoutMs` | `15000` | How long to wait for the checkout to load before emitting `error` with `origin_not_allowed`. |

Before 0.3.0 the default `checkoutOrigin` was `https://pay.vexwallet.co`. That host keeps serving embedded checkouts, so passing `checkoutOrigin: 'https://pay.vexwallet.co'` explicitly still works.

## Troubleshooting

- **`origin_not_allowed`** — the page's origin is not in the session's `allowedOrigins`. Live sessions accept `https://` origins only; test-mode sessions also accept `http://localhost:*`.
- **`invalid_client_secret`** — the secret is wrong or belongs to another session. Create a fresh session per checkout.
- **Nothing happens on `completed`** — events are advisory. Always confirm the payment on your server before shipping.

## License

MIT
