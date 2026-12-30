# AWS staging server

Private staging on one EC2 server. Set up and checked on 2026-12-28 from commit `553fa02`.
Not a production release: see the [deployment checklist](../../deliverables/deployment/DEPLOYMENT_CHECKLIST.md).

| Piece | Value |
|---|---|
| Account / region | `552883520430` / `ap-southeast-2` (Sydney), the only region the project supports |
| Server | `cardboard-staging`, `i-0410a1a64348f3756`, `t3.small`, Ubuntu 24.04, 2 GB swap |
| Disk | 30 GB encrypted. It is kept if the server is terminated |
| Firewall | `sg-0299257f0aee47e9c`, only ports 80 and 443 open. Admin access is only through AWS SSM |
| Roles | `cardboard-staging-ec2` (SSM access), `cardboard-staging-dlm` (backups) |
| Backups | Daily disk snapshot at 20:00 UTC, last 7 kept (`policy-02df33c8d5d36bee8`). Restore is not rehearsed |
| Release files | Private bucket `cardboard-staging-releases-552883520430` |

The account is on the AWS Free plan: $100 credits, ending 2027-06-28. AWS closes the account when
either runs out unless it is upgraded. Do not keep the only copy of real data here.

## Use it (PowerShell, repo root)

```powershell
aws login --region ap-southeast-2
powershell -ExecutionPolicy Bypass -File deploy\aws\connect.ps1                  # then open http://localhost:3000
powershell -ExecutionPolicy Bypass -File deploy\aws\connect.ps1 -ShowAdminLogin  # first admin login
```

Stop the local app first if it already uses port 3000. `TOKEN_EXPIRED` at login can mean the PC clock is wrong.

## Web address (live since 2026-12-30)

`https://cardboardpackage.com` is the official address. `www` forwards to it. `https://3-24-63-152.sslip.io` still works and
GitHub Actions uses it for the version check, but the app only trusts form submissions from the official address in some places.
Fixed IP `3.24.63.152`, HTTPS by Caddy in Docker (`compose.https.yml`, `Caddyfile`).

- No shared password since 2026-12-29 (owner's request). The console and portals need their own sign-in.
- Hidden from search engines (`X-Robots-Tag` in `Caddyfile`) until the owner says the site is ready for the public.
- DNS is at Namecheap: A record `@`. Its **HTTPS switch must stay OFF**. ON sends visitors through Namecheap's proxy and causes a redirect loop.
- Change addresses: `/opt/cardboard/aws/enable-https.sh cardboardpackage.com 3-24-63-152.sslip.io`. It keeps `.bak` copies in `/opt/cardboard/config`.
- By hand, always pass all three Compose files (see `pull-release.sh`).

SSM "Run Command" returns AccessDenied on this server since 2026-12-29 (cause unknown). Interactive sessions work.

## Automatic updates from GitHub

1. Open a pull request into `main`. GitHub adds the reviewer from `.github/CODEOWNERS` (`muhammadd7`). `ci.yml` runs lint, typecheck and all tests.
2. The reviewer approves and merges. Nobody can approve their own pull request.
3. `deploy.yml` checks that the pull request was approved and `CI passed` was green. A direct push to `main` stops here.
4. It builds both images, stores them in ECR and writes the version to `s3://cardboard-staging-releases-552883520430/deploy/current`.

GitHub also needs a branch rule on `main`: require a pull request, 1 approval, the `CI passed` check and an up-to-date branch.

`pull-release.sh` on the server checks that file every minute (`cardboard-deploy.timer`), stops the app briefly, runs the
migrate step (which keeps a verified database backup) and starts the new version. If it is not healthy, the previous images
come back. The database is not rolled back. Result: `/__release` on the site, details in `/opt/cardboard/deploy.log`.

- GitHub signs in with OIDC as `cardboard-github-deploy`. Only `main` of this repository can use it. No AWS keys are stored.
- Changes to files in `deploy/` are **not** installed automatically. Copy them to `/opt/cardboard/aws` or `current/deploy` by hand.
- Pause updates: `systemctl disable --now cardboard-deploy.timer` on the server.

## On the server

- `/opt/cardboard/current` points to the live release. Settings and the admin password are in `/opt/cardboard/config` (root only).
- `user-data.sh` ran at first boot. `install-release.sh` unpacks and builds a release but does not start it.
- Build on `m7i-flex.large` (8 GB). The website build was not tried on 2 GB. The running server uses about 0.9 GB.
- Providers are off, email is mock, and there are no provider keys. The database started empty.
- Data is in the Docker volume `deploy_trade-data`. Never run `docker compose down -v`.

## AI on the server (off)

The site runs with `CARDBOARD_DISABLE_PROVIDERS=1`, so no AI is used. To turn on Amazon Bedrock, the owner must approve the cost first. Then:

1. Allow the role `cardboard-staging-ec2` to call `bedrock:InvokeModel` on the chosen model and its inference profile only.
2. Set the instance metadata hop limit to 2 (it is 1). Containers cannot use the server's AWS role with 1.
3. In `/opt/cardboard/config/backend.env` set `AI_PROVIDER=bedrock` and `BEDROCK_PAID_USE_CONFIRMED=true`, plus the switch of each agent that should use it.
4. Turn off `CARDBOARD_DISABLE_PROVIDERS`. This also turns on every other provider that has a key, so check `backend.env` first.

Step 2 lets every container on the server use its AWS role, so keep that role small. Settings: [bedrock.md](../../backend/agents/supplier_qualification/context/bedrock.md).

## Supplier invitation emails (on since 2026-12-30)

Admins can send real invitation emails; each one needs `SEND LIVE`. An invitation link shared by hand also works. How it was turned on, after the owner said yes:

1. Check in Resend that `cardboardpackage.com` is verified.
2. Put these in `/opt/cardboard/config/backend.env`: `SUPPLIER_EMAIL_MODE=resend`, `SUPPLIER_LIVE_SEND_AUTHORIZATION=authorized`, `STOCK_RESEND_DOMAIN_VERIFIED=true`, `RESEND_API_KEY`.
3. Recreate the `api` container.

To turn it off, set `SUPPLIER_EMAIL_MODE=mock` and recreate `api`. Leave `STOCK_EMAIL_MODE=mock`, so stock emails and drafts stay off. Do not set `STOCK_ENVIRONMENT=production` for this: it makes uploads need a virus scanner, which is not installed.
