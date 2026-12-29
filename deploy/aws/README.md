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

## Team link (live since 2026-12-29)

`https://3-24-63-152.sslip.io`, fixed IP `3.24.63.152`, HTTPS (`compose.https.yml`, `Caddyfile`).
The owner removed the shared team password on 2026-12-29, so anyone with the link can see the public site. The console and
portals still need their own sign-in. sslip.io is a free outside DNS service.

To move to `staging.cardboardpackage.com`: add an A record to the fixed IP at Namecheap, then run
`/opt/cardboard/aws/enable-https.sh staging.cardboardpackage.com` on the server.

The app now expects the team link as its address, so some actions may be refused through `http://localhost:3000`.
By hand, always pass all three Compose files (see `pull-release.sh`).

SSM "Run Command" returns AccessDenied on this server since 2026-12-29 (cause unknown). Interactive sessions work.

## Automatic updates from GitHub

`.github/workflows/deploy.yml` runs lint, typecheck and tests on every pull request and push to `main`. A push to `main` then
builds both images, stores them in ECR and writes the version to `s3://cardboard-staging-releases-552883520430/deploy/current`.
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
