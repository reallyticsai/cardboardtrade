/*
 * Where each record page was opened from. Pure rules; the browser part is components/console/trail.ts.
 */
export type Stop = { path: string; url: string; label: string };
export type Trail = { last?: Stop; from: Record<string, Stop> };

// One-time messages must not show again when the user comes back.
const ONE_TIME = ["ok", "err", "warn", "saved", "error", "msg", "add", "again"];

/** The new trail after opening `path?query`. A tab page has a `label`; a record page has none and names itself later. */
export function arrive(trail: Trail, path: string, query: string, label: string): Trail {
  const record = !label;
  const params = new URLSearchParams(query);
  for (const key of ONE_TIME) params.delete(key);
  const last = trail.last, rest = params.toString(), same = last?.path === path;
  // A record keeps the name it gave itself while only its query changes.
  const stop: Stop = { path, url: rest ? `${path}?${rest}` : path, label: record && same ? last.label : label };
  const from = { ...trail.from };
  const opened = last && !same && record
    && !last.path.startsWith(`${path}/`)       // coming back up from a page below this record
    && from[last.path]?.path !== path;         // coming back from a page this record opened
  if (opened) {
    delete from[path];
    from[path] = last;
    for (const old of Object.keys(from).slice(0, -40)) delete from[old];
  }
  return { last: stop, from };
}

export function rename(trail: Trail, path: string, label: string): Trail {
  return trail.last?.path === path ? { ...trail, last: { ...trail.last, label } } : trail;
}
