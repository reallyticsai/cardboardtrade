import { NextResponse } from "next/server";
import { logout } from "@/lib/trade/auth";

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== req.headers.get("host")) return NextResponse.json({ error: "Untrusted origin" }, { status: 403 });
  await logout();
  return NextResponse.redirect(new URL("/console/login", req.url), 303);
}
