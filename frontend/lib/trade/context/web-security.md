# Website security layer

> Last verified against code: 2026-12-31

## Purpose
Every page, action and API route checks the user itself. The parts below are extra protection on top.

## `frontend/proxy.ts` (runs before every page)
1. Sends a signed-out visitor from `/console/*` to the sign-in page.
2. Refuses large forms before reading them: 64 KB for visitors, 8 MB for signed-in buyers and suppliers, 26 MB for the signed-in console. A form without a length is refused. A small form sent after the sign-in ran out still reaches the page, which asks the visitor to sign in.
3. Adds the content security policy. Only our own scripts run. Console, sign-in, buyer and supplier pages get a new random code (nonce) on each visit. Pages built in advance (`/`, `/catalog`, `/become-a-supplier`, `/console/login`) cannot carry one, so they allow inline scripts. They show no user data.
4. When `SUPPLIER_PUBLIC_URL` is `https://`, it tells browsers to use HTTPS only.

It does not run for `/api/*`. If you add a page area with user data, add it to `DYNAMIC_AREAS`. If a page needs a script, image or connection from another site, the policy blocks it until you add that site.

`next.config.ts` sets `proxyClientMaxBodySize` to 26 MB. Next cuts a body off at 10 MB without an error when a proxy file exists, so keep it above the 25 MB action limit.

## Headers
`next.config.ts` adds them to every answer: no content guessing, no framing by other sites, a short referrer, and no camera, microphone, location or payment access.

## Messages in page links (`notice.ts`)
After a form is saved, the message travels in the link. `sealNotice(text)` signs it and `readNotice(value, fallback)` shows it only if this server signed it. So nobody can send staff a link to our site that shows a made-up message. The key is in memory: after a restart an old link shows the general text. Always use both functions for text in a link.

## Links from saved data (`web-url.ts`)
`webUrl(value)` returns the address only for `http` and `https`. Use it before you make a supplier or buyer value clickable.

## Public quote form (`enquiry-request.ts`, `scan.ts`)
- 6 enquiries per visitor and 300 in total per 15 minutes.
- 500 MB of attachments per day for all visitors, and 100 MB for one visitor. After that, text enquiries still work. Files that are not kept do not count.
- Per-visitor limits need `TRUSTED_PROXY_HOPS`. All IPv6 addresses in one `/64` block count as one visitor.
- Files are checked by ClamAV when it is installed. `UPLOAD_REQUIRE_MALWARE_SCAN=true` refuses unchecked files.

## Public webhook address (`webhook-forward.ts`)
- `POST /api/v1/stock-hooks/resend` is open to the internet, because Resend has no login.
- The website refuses more than 256 KB and calls without signature headers. It forwards only the body, the content type and the three signature headers, never cookies. The backend checks the signature and decides.
- The caller sees only a status and a short message, never backend details.

## Tests
- `node --test scripts/webhook-time.test.mjs`: the public webhook address and Pakistan time.
- `node --test scripts/security-helpers.test.mjs`: passwords, messages, links and visitor addresses.
- `scripts/security-browser.mjs`: attacks a disposable server (guessing, forged links, injected scripts, other buyers' requests, large uploads). Needs `BASE_URL`, `API_URL` and `TRADE_DATA_DIR`. With `PROXY_URL` (the same site on a second port, started with `TRUSTED_PROXY_HOPS=1` and an https `SUPPLIER_PUBLIC_URL`) it also tests the per-visitor limits.
- `scripts/enquiry-request.test.mjs`: the public form limits.
