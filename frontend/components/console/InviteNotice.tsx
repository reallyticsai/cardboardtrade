import type { InviteResult } from "@/lib/trade/supplier-invites";
import { Notice } from "./workspace";
import SubmitButton from "./SubmitButton";

/** What happened to an invitation, with "Send again" next to it when it did not go out. */
export default function InviteNotice({ result, again }: { result: InviteResult | null; again?: () => Promise<void> }) {
  if (!result) return null;
  return (
    <Notice tone={result.kind === "ok" ? "good" : result.kind === "warn" ? "warn" : "bad"}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="min-w-0 flex-1 basis-64 [overflow-wrap:anywhere]">{result.message}</p>
        {again && result.kind !== "ok" && <form action={again}><SubmitButton className="btn bg-paper text-ink">Send again</SubmitButton></form>}
      </div>
    </Notice>
  );
}
