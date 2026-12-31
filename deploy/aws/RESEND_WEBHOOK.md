# Turn on delivery status for invitation emails

Resend sends the invitation emails. After this setup it also tells the platform what happened to each one, so the console shows "delivered", "delayed" or "failed" instead of only "sent".

It takes one webhook in Resend and one secret on the server. No real email is switched on or off by these steps.

## Before you start
- The pull request with the public webhook address must be merged and live. Check it from any computer:

  ```sh
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://cardboardpackage.com/api/v1/stock-hooks/resend
  ```

  `401` is right: the address works and refuses a call without a signature. `404` means the new version is not live yet.
- You need access to the Resend account and to the server.

## Steps
1. **Resend.** Open Webhooks and add one.
   - Address: `https://cardboardpackage.com/api/v1/stock-hooks/resend`
   - Events: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`
   - Do not choose `email.received`. Reading incoming mail is off on the server, so those calls would fail and Resend would keep repeating them.
2. **Copy the signing secret** of this webhook. It starts with `whsec_`. Do not put it in chat, email or Git.
3. **Server.** Open the settings file and add the secret on its own line. If the line is already there, replace its value.

   ```sh
   sudo nano /opt/cardboard/config/backend.env
   ```

   ```
   STOCK_WEBHOOK_SECRET=whsec_...
   ```

   Change nothing else. `STOCK_EMAIL_MODE` stays `mock` and `STOCK_INBOUND_AUTHORIZED` stays off.
4. **Restart only the `api` container**, so it reads the secret. The console cannot load data for a few seconds.

   ```sh
   cd /opt/cardboard/current
   sudo docker compose --env-file deploy/.env --env-file /opt/cardboard/config/release.env \
     -f deploy/compose.single-host.yml -f /opt/cardboard/aws/compose.https.yml -f /opt/cardboard/aws/compose.release.yml \
     up -d --no-deps --no-build --force-recreate api
   ```

   Never run `docker compose down -v`. It deletes the data.

## Check that it works
1. In the console open AI Control Center, Email Operations. "Webhook signing" must say **Configured**.
2. Send one invitation to an address you own, from Suppliers, Supplier access.
3. After about a minute reload the page. "Last invitation" must say **delivered**.
4. In Resend the webhook must show answers with code `200`.

## If it does not work
| Resend shows | Meaning | What to do |
|---|---|---|
| `404` | The new version is not live | Wait for the release, then try again |
| `401` | The secret does not match, or the server clock is more than 5 minutes off | Copy the secret again and repeat steps 3 and 4 |
| `413` | The message is larger than 256 KB | Not expected for these events. Tell the developer |
| `503` | No secret on the server, `email.received` was chosen, or the `api` container is down | Check steps 1, 3 and 4 |

Resend repeats failed calls by itself, so events sent during the setup are not lost straight away. The same event twice does no harm.

To turn it off, delete the webhook in Resend.

How the check works: [resend-mail-webhooks.md](../../backend/agents/supplier_stock_monitor/context/resend-mail-webhooks.md).
