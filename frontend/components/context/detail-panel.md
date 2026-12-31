# Detail panel

> Last verified against code: 2026-12-31

One panel shows the details of a record in every AI agent. It is `components/console/DetailPanel.tsx`.

## What it looks like
- **Top (fixed):** name, status, place, and an X to close.
- **Card:** `ContactCard` shows email, phone and website once each, with a copy button.
- **Tabs:** usually Overview, Evidence, Duplicates, History. An agent without that data does not show the tab.
- **Bottom (fixed):** the review note, one main button, one second button, and a "More" menu.
- Only the middle scrolls. On a phone the panel fills the screen.

## Rules
- It closes with X, Escape or a click outside. If a note was typed, it asks first. Pass `dirty` for other typed input.
- Show errors in `notice`. The page behind is covered, so a message there is not seen.
- Do not print JSON. `DataRows` turns saved data of any shape into rows and leaves nothing out.
- `EvidenceList` shows one row per fact. The website text opens only after "Show source text".
- Long work forms (email draft editor, RFQ corrections) stay on the page. They do not go into the panel.

## Example
```tsx
{lead && <DetailPanel title={lead.company} status={<Pill>{lead.status}</Pill>} place="Lahore, Pakistan" onClose={() => setLead(null)}
  card={<ContactCard email={lead.email} phone={lead.phone} website={lead.website} />}
  tabs={[{ id: "overview", label: "Overview", content: <Tags items={lead.products} /> }, { id: "history", label: "History", content: <HistoryList items={items} /> }]}
  note={{ value: note, onChange: setNote }}
  primary={{ label: "Approve for qualification", onClick: approve, disabled: busy }}
  secondary={{ label: "Dismiss", onClick: dismiss, disabled: busy }}
  more={[{ label: "Return to pending", onSelect: reopen }]} />}
```

## Clean contact details
`lib/trade/contact.ts` cleans what is shown: `formatPhone`, `cleanEmail`, `cleanQuote`. It never changes saved data. The backend has the same rules in `backend/agents/supplier_discovery/contact.py`.

## Tests
`node --test scripts/trail.test.mjs` covers the Back link rules and the contact cleaning.
