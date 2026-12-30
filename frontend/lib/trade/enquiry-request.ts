import "server-only";
import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { trustedClientIp } from "./client-ip";

export const MAX_ENQUIRY_FILES = 8;
export const MAX_ENQUIRY_FILE_BYTES = 10 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_ENQUIRY_FILES * MAX_ENQUIRY_FILE_BYTES + 1024 * 1024;
const WINDOW_SECONDS = 15 * 60;
const PER_VISITOR_LIMIT = 6;
const SHARED_LIMIT = 300;
/** Strangers can use this form, so one day of attachments may never fill the disk that also holds the database. */
const DAILY_ATTACHMENT_BYTES = 500 * 1024 * 1024;
/** One visitor's share of that, so a single visitor cannot use it up for everyone. */
const DAILY_VISITOR_BYTES = 100 * 1024 * 1024;

/** A code for the visitor (not the address itself), or null when the address cannot be trusted. */
export async function enquiryVisitor() {
  const address = await trustedClientIp();
  return address && createHash("sha256").update(address).digest("hex");
}

export function enquiryRetryAfter(database: Database.Database, visitor: string | null) {
  const seconds = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(seconds / WINDOW_SECONDS);
  const read = database.prepare("SELECT attempts FROM enquiry_request_limits WHERE bucket=? AND visitor=?");
  const write = database.prepare(`INSERT INTO enquiry_request_limits (bucket, visitor, attempts) VALUES (?, ?, 1)
    ON CONFLICT (bucket, visitor) DO UPDATE SET attempts = attempts + 1`);
  const attempts = (key: string) => (read.get(bucket, key) as { attempts: number } | undefined)?.attempts ?? 0;
  const allowed = database.transaction(() => {
    database.prepare("DELETE FROM enquiry_request_limits WHERE bucket < ?").run(bucket);
    if (attempts("shared") >= SHARED_LIMIT || (visitor && attempts(visitor) >= PER_VISITOR_LIMIT)) return false;
    write.run(bucket, "shared");
    if (visitor) write.run(bucket, visitor);
    return true;
  }).immediate();
  return allowed ? null : WINDOW_SECONDS - seconds % WINDOW_SECONDS;
}

/**
 * Books disk space for these files, or returns null when today's space is used up. Call the returned function to give
 * the space back when the files are not kept. The counts live in the same table under the last time bucket of the day,
 * so the normal clean-up removes them tomorrow.
 */
export function reserveAttachmentSpace(database: Database.Database, bytes: number, visitor: string | null) {
  const day = 24 * 3600, seconds = Math.floor(Date.now() / 1000);
  const bucket = (Math.floor(seconds / day) + 1) * day / WINDOW_SECONDS - 1;
  const limits: [string, number][] = [["attachment-bytes", DAILY_ATTACHMENT_BYTES]];
  if (visitor) limits.push([`attachment-bytes|${visitor}`, DAILY_VISITOR_BYTES]);
  const read = database.prepare("SELECT attempts FROM enquiry_request_limits WHERE bucket=? AND visitor=?");
  const add = database.prepare(`INSERT INTO enquiry_request_limits (bucket, visitor, attempts) VALUES (?, ?, ?)
    ON CONFLICT (bucket, visitor) DO UPDATE SET attempts = attempts + excluded.attempts`);
  const booked = database.transaction(() => {
    if (limits.some(([key, maximum]) => ((read.get(bucket, key) as { attempts: number } | undefined)?.attempts ?? 0) + bytes > maximum)) return false;
    for (const [key] of limits) add.run(bucket, key, bytes);
    return true;
  }).immediate();
  return booked ? () => {
    const giveBack = database.prepare("UPDATE enquiry_request_limits SET attempts = attempts - ? WHERE bucket=? AND visitor=?");
    for (const [key] of limits) giveBack.run(bytes, bucket, key);
  } : null;
}

export async function readEnquiryForm(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
    return { error: "Request exceeds 81 MB.", status: 413 } as const;
  }

  let size = 0;
  let tooLarge = false;
  const content = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        tooLarge = true;
        controller.error(new Error("Enquiry body too large"));
        return;
      }
      controller.enqueue(chunk);
    },
  }));
  try {
    const headers = { "Content-Type": request.headers.get("content-type") ?? "" };
    return { form: await new Response(content, { headers }).formData() };
  } catch {
    return tooLarge
      ? { error: "Request exceeds 81 MB.", status: 413 } as const
      : { error: "Invalid request.", status: 400 } as const;
  }
}
