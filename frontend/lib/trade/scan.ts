import "server-only";
import { execFile } from "node:child_process";

/** The file is infected, or it could not be checked although this server requires a check. */
export class UnsafeFile extends Error {}

/**
 * Checks a stored upload with ClamAV when it is installed. With UPLOAD_REQUIRE_MALWARE_SCAN=true a missing or broken
 * scanner also refuses the file. The backend uses the same rule in agents/supplier_stock_monitor/attachments.py.
 */
export async function scanFile(file: string) {
  const outcome = await new Promise<"clean" | "missing" | "refused">((resolve) => {
    execFile("clamscan", ["--no-summary", file], { timeout: 60_000, windowsHide: true }, (error) =>
      resolve(!error ? "clean" : error.code === "ENOENT" ? "missing" : "refused"));
  });
  if (outcome === "refused" || (outcome === "missing" && process.env.UPLOAD_REQUIRE_MALWARE_SCAN === "true")) {
    throw new UnsafeFile("The attachment did not pass the malware check");
  }
}
