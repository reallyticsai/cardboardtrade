"use client";

import { useActionState, type ReactNode } from "react";
import { Notice } from "./workspace";

export type InviteState = { url?: string; error?: string };

export default function InviteLink({ action, linkLabel, children }: {
  linkLabel: string;
  children?: ReactNode;
  action: (previous: InviteState, form: FormData) => Promise<InviteState>;
}) {
  const [state, issue, pending] = useActionState(action, {});
  if (state.url) {
    return <div className="grid gap-2">
      <Notice tone="good">Invitation ready. Share this one-time link privately with the account holder.</Notice>
      <label className="grid gap-1 text-sm">{linkLabel}
        <input className="field" value={state.url} readOnly onFocus={(event) => event.currentTarget.select()} />
      </label>
    </div>;
  }
  return <form action={issue} className="grid justify-items-start gap-2">
    {children}
    <button className="btn !h-9 !px-3 border border-line bg-paper text-sm hover:bg-bone" disabled={pending}>Create invitation link</button>
    {state.error && <Notice tone="bad">{state.error}</Notice>}
  </form>;
}
