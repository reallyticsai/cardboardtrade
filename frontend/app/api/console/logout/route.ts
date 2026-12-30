import { NextResponse } from "next/server";
import { logout } from "@/lib/trade/auth";

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== req.headers.get("host")) return NextResponse.json({ error: "Untrusted origin" }, { status: 403 });
  await logout();
  // A relative address: behind the HTTPS proxy, req.url is http(s)://localhost:3000, which visitors cannot open.
  return new NextResponse(null, { status: 303, headers: { Location: "/login?account=staff" } });
}
