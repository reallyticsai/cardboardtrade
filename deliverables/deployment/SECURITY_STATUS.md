# Security status

Python advisories went from 16 across six packages to **0** in the
clean environment. The full dependency lock resolves for Windows testing and
passes a Linux x86-64 binary-wheel dry run. npm audit reported **5**
after remediation. The clean original lock reported 16, including one critical development advisory and three high entries. Five moderate entries refer to glob and packages that depend on it through ExcelJS. The glob advisory concerns specific ignore-pattern behavior; no affected invocation was identified in the application workbook paths. Upgrading glob across major versions under the current archiver utilities risks incompatible callback behavior. Track the remaining upstream chain for replacement. [Glob advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)

Controlled regressions cover session hashing/expiry, staff and portal role
denials, account scoping, approved document access, same-origin checks, upload
limits, crawler SSRF and robots protections, workflow state and idempotency.
Exhaustive per-endpoint role coverage, production TLS/origin, production
logging and malware scanner checks remain open. Keep FastAPI off the public
network. Restrict forwarded headers to trusted reverse proxies and exclude
credential-bearing paths, queries, bodies and headers from production logs.

The prior audit identified 164 historical SQLite backup paths. Treat those
objects as potentially sensitive until privately reviewed. Rotate any
credential demonstrated exposed. A path inventory does not establish whether
business records or active secrets were leaked. Git history was preserved.

## Update 2026-12-29

- The Python and npm lock files report no known vulnerabilities (OSV and npm audit). They passed all 828 backend tests, the build and the browser checks on Windows.
- A test calls every backend route signed out. A route without a sign-in check now fails the build.
- The website sends a content security policy and the usual security headers. Sign-in, forms and uploads have limits.
- All 56 SQLite files in Git history were opened. They are test databases with made-up `test.invalid` accounts and no business data. No live key from the current `.env` files was found in the history.
- Before the site is public, follow "Security settings before the site is public" in [deploy/README.md](../../deploy/README.md). TLS, the reverse proxy, ClamAV and the Linux containers are not tested yet.
