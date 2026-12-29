import { NextResponse, type NextRequest } from "next/server";

/*
 * Runs before every page. It adds the content security policy (so injected scripts cannot run), sends signed-out
 * visitors away from the console early, and refuses oversized forms. It is an extra layer: every page, action and
 * API route still checks the user itself.
 */
const MB = 1024 * 1024;
/** Built once without a visitor, so they cannot carry a per-visit nonce. They show no user data. */
const STATIC_PAGES = new Set(["/", "/catalog", "/become-a-supplier", "/console/login"]);
const DYNAMIC_AREAS = /^\/(console|login|buyer|supplier)(\/|$)/;

function contentPolicy(script: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' ${script}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

/** The largest form this page may receive. Files go up only from signed-in pages. A small form still passes after the
 * sign-in ran out, so the page itself can send the visitor to the sign-in page. */
function bodyLimit(path: string, request: NextRequest) {
  const signedIn = (cookie: string) => request.cookies.has(cookie);
  if (/^\/console(\/|$)/.test(path) && signedIn("cp_session")) return 26 * MB;
  if (/^\/buyer(\/|$)/.test(path) && signedIn("cp_buyer_session")) return 8 * MB;
  if (/^\/supplier(\/|$)/.test(path) && signedIn("cp_supplier_session")) return 8 * MB;
  return 64 * 1024;
}

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const length = request.headers.get("content-length");
    if (length === null) return new NextResponse("Length required", { status: 411 });
    if (!(Number(length) <= bodyLimit(path, request))) return new NextResponse("Request too large, or sign in first", { status: 413 });
  } else if (/^\/console(\/|$)/.test(path) && path !== "/console/login" && !request.cookies.has("cp_session")) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "?account=staff";
    return NextResponse.redirect(login);
  }

  const headers = new Headers(request.headers);
  let policy: string;
  if (DYNAMIC_AREAS.test(path) && !STATIC_PAGES.has(path)) {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    policy = contentPolicy(`'nonce-${nonce}' 'strict-dynamic'`);
    headers.set("content-security-policy", policy); // Next reads the nonce from here and adds it to its scripts
  } else {
    policy = contentPolicy("'unsafe-inline'");
    headers.delete("content-security-policy");
  }
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  // Browsers must keep using HTTPS, but only once the public address really is HTTPS.
  if (process.env.SUPPLIER_PUBLIC_URL?.startsWith("https://")) response.headers.set("strict-transport-security", "max-age=31536000");
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|img/|video/|icon.svg).*)"],
};
