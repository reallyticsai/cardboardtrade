import "server-only";
import { portal } from "./supplier-portal";
import { sealNotice } from "./notice";
import { TEST_MODE_INVITE, attempt, cleanMessage } from "./supplier-workspace";

export type InviteResult = { kind: "ok" | "warn" | "err"; message: string };


/**
 * Emails one invitation. The click on the button is the confirmation that live email asks for, so there is nothing to type.
 * Every backend check (role, approval, Pakistan, live switches, hourly limit) still applies.
 */
export async function sendInvitation(target: { vendor: number } | { application: string }): Promise<InviteResult> {
  const send = { resend: true, authorization: "SEND LIVE" };
  const outcome = await attempt("vendor" in target
    ? portal(`/admin/vendors/${target.vendor}/invite`, send, "admin")
    : portal("/admin/invitations", { ...send, application_id: target.application }, "admin"));
  if (!outcome.ok) return { kind: "err", message: `Not sent: ${outcome.detail}` };
  return outcome.data.mode === "resend"
    ? { kind: "ok", message: `Invitation sent to ${outcome.data.recipient ?? "the supplier"}.` }
    : { kind: "warn", message: TEST_MODE_INVITE };
}

/** The result as page-link values. `again` names the supplier, so the page can offer "Send again" next to the message. */
export const inviteQuery = (result: InviteResult, before = "", again: string | number = "") => new URLSearchParams({
  [result.kind]: sealNotice(before + result.message), ...(again ? { again: String(again) } : {}),
});

export type InviteFlash = { ok?: string; warn?: string; err?: string };
export function readInvite(query: InviteFlash): InviteResult | null {
  for (const kind of ["err", "warn", "ok"] as const) {
    const message = query[kind] ? cleanMessage(query[kind], kind === "ok" ? "Saved." : undefined) : "";
    if (message) return { kind, message };
  }
  return null;
}
