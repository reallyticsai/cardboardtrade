"use client";

import { useFormStatus } from "react-dom";

/** A submit button that is off while its form is being sent, so a double click cannot send twice. */
export default function SubmitButton({ children, pending: wait = "Sending…", className = "btn" }: { children: React.ReactNode; pending?: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} aria-busy={pending}>{pending ? wait : children}</button>;
}
