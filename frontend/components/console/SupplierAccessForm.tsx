"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Notice } from "./workspace";

export type AccessValues = { company: string; email: string; city: string; address: string; evidence: string; phone: string; website: string; type: string; lines: string[]; notes: string };
export type AccessState = { n: number; error?: string; matches?: { id: number; name: string }[]; askAdmin?: boolean; values?: AccessValues };

const TYPES = ["manufacturer", "converter", "mill", "trader"];

/** The one form to add and invite a supplier. What was typed stays in the form when something is refused. */
export default function SupplierAccessForm({ action, initial, source, cities, lines, canSave }: {
  action: (previous: AccessState, form: FormData) => Promise<AccessState>;
  initial: AccessValues; source: "new" | "vendor" | "lead"; cities: string[]; lines: string[]; canSave: boolean;
}) {
  const [state, submit, pending] = useActionState(action, { n: 0 });
  const v = state.values ?? initial;
  const existing = source === "vendor";
  const types = v.type && !TYPES.includes(v.type) ? [v.type, ...TYPES] : TYPES;
  const allLines = [...new Set([...lines, ...initial.lines])];
  return (
    <form action={submit} key={state.n} className="grid gap-4">
      {state.error && <div className="[&>*]:!mb-0"><Notice tone="bad">
        <p>{state.error}</p>
        {state.matches?.map((match) => <p key={match.id} className="mt-1.5"><Link className="font-medium underline" href={`/console/verification/suppliers?vendor=${match.id}`}>Use {match.name}</Link></p>)}
      </Notice></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="field-label">Company name</span><input className="field" name="company" required minLength={2} maxLength={160} defaultValue={v.company} readOnly={existing} /></label>
        <label><span className="field-label">Business email</span><input className="field" name="email" type="email" required maxLength={254} defaultValue={v.email} /></label>
        <label><span className="field-label">City in Pakistan</span><input className="field" name="city" list="supplier-cities" required minLength={2} maxLength={100} defaultValue={v.city} /></label>
        <label><span className="field-label">Facility address</span><input className="field" name="address" required minLength={5} maxLength={300} defaultValue={v.address} /></label>
      </div>
      <datalist id="supplier-cities">{cities.map((city) => <option key={city} value={city} />)}</datalist>
      <label><span className="field-label">How you verified this facility</span><textarea className="field" name="evidence" rows={3} required minLength={8} maxLength={1000} defaultValue={v.evidence} /></label>
      <details className="rounded-[6px] border border-line" open={source === "lead"}>
        <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">More details <span className="font-normal text-stone">(optional)</span></summary>
        <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
          <label><span className="field-label">Phone / WhatsApp</span><input className="field" name="phone" maxLength={80} defaultValue={v.phone} /></label>
          <label><span className="field-label">Website</span><input className="field" name="website" maxLength={1000} defaultValue={v.website} /></label>
          <label><span className="field-label">Type</span><select className="field" name="type" defaultValue={v.type || "manufacturer"}>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label><span className="field-label">Notes</span><input className="field" name="notes" maxLength={5000} defaultValue={v.notes} /></label>
          <fieldset className="sm:col-span-2"><legend className="field-label">Product lines</legend>
            <div className="flex flex-wrap gap-2">{allLines.map((line) => <label key={line} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm ring-1 ring-line"><input type="checkbox" name="lines" value={line} defaultChecked={v.lines.includes(line)} className="accent-accent" />{line}</label>)}</div>
          </fieldset>
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ink" name="intent" value="invite" disabled={pending}>{pending ? "Working…" : existing ? "Send invitation" : "Create supplier and send invitation"}</button>
        {canSave && <button className="btn" name="intent" value="save" formNoValidate disabled={pending}>{existing ? "Open account without inviting" : "Save without inviting"}</button>}
      </div>
      <p className="text-[12.5px] leading-relaxed text-stone">The invitation goes to the business email.{canSave && (existing
        ? " Without inviting, only the account is opened with this email. Other changes are not saved."
        : " Without inviting, only the company name is needed.")}</p>
    </form>
  );
}
