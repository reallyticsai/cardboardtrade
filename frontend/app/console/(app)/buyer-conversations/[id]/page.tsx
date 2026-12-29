import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import CustomerDelivery from "@/components/CustomerDelivery";
import DealConversation from "@/components/DealConversation";
import BuyerQuoteCard from "@/components/BuyerQuoteCard";
import ShipmentBookings from "@/components/console/ShipmentBookings";
import BuyerPriceEvidence, { type BuyerPriceEvidenceItem } from "@/components/console/BuyerPriceEvidence";
import { PageHead, Panel } from "@/components/console/ui";
import { Breadcrumbs, ErrorState, Notice, StatusBadge, type LoadFailure } from "@/components/console/workspace";
import { requireUser } from "@/lib/trade/auth";
import { readNotice, sealNotice } from "@/lib/trade/notice";
import { permits } from "@/lib/trade/roles";
import { appointmentForm, type Deal, dealQuotes, formText, saveDeal, shareDocument, staffDeal, validDealId } from "@/lib/trade/deal-thread";

export const metadata = { title: "Buyer RFQ conversation" };

async function message(id: string, form: FormData) {
  "use server";
  await saveDeal("staff", id, "/messages", { action_key: formText(form, "action_key"), text: formText(form, "text") });
}
async function appointment(id: string, form: FormData) {
  "use server";
  await saveDeal("staff", id, "/appointments", appointmentForm(form));
}
async function cancel(id: string, form: FormData) {
  "use server";
  await saveDeal("staff", id, "/appointments/cancel", {
    action_key: formText(form, "action_key"), expected_id: Number(form.get("expected_id")), note: formText(form, "note"),
  });
}
async function assign(id: string, form: FormData) {
  "use server";
  await requireUser("admin");
  await saveDeal("staff", id, "/assignment", { user_id: Number(form.get("user_id")) || null });
}

async function publish(id: string, form: FormData) {
  "use server";
  await requireUser("admin");
  await saveDeal("staff", id, "/quote", { export_id: Number(form.get("export_id")) });
}

async function share(id: string, form: FormData) {
  "use server";
  await shareDocument("staff", id, form);
}

async function publishDelivery(id: string, form: FormData) {
  "use server";
  await saveDeal("staff", id, "/delivery", {
    status: formText(form, "status"), expected_date: formText(form, "expected_date") || null,
    tracking_reference: formText(form, "tracking_reference"), note: formText(form, "note"),
    proof_document_id: formText(form, "proof_document_id") || null,
    shipment_reference: formText(form, "shipment_reference") || null,
    handoff_reference: formText(form, "handoff_reference"), carrier_release_reference: formText(form, "carrier_release_reference"),
  });
}

async function recordPriceEvidence(id: string, form: FormData) {
  "use server";
  await requireUser("buyerWork");
  const sourceKind = formText(form, "source_kind");
  const sourceUrl = formText(form, "source_url").trim();
  const documentId = formText(form, "document_id").trim();
  const response = await staffDeal(`/${id}/price-evidence`, {
    source_kind: sourceKind,
    product_description: formText(form, "product_description"),
    specification: formText(form, "specification"),
    quantity: formText(form, "quantity"),
    quantity_unit: formText(form, "quantity_unit"),
    total_price: formText(form, "total_price"),
    currency: formText(form, "currency").trim().toUpperCase(),
    delivery_basis: formText(form, "delivery_basis"),
    shipping_included: form.get("shipping_included") === "on",
    tax_included: form.get("tax_included") === "on",
    observed_on: formText(form, "observed_on"),
    source_label: formText(form, "source_label"),
    source_url: sourceUrl || null,
    document_id: documentId || null,
    source_terms_confirmed: form.get("source_terms_confirmed") === "on",
  }, { "Idempotency-Key": randomUUID() }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) {
    const error = typeof result?.detail === "string" ? result.detail : "Could not record price evidence.";
    redirect(`/console/buyer-conversations/${id}?${new URLSearchParams({ error: sealNotice(error.slice(0, 240)) })}`);
  }
  redirect(`/console/buyer-conversations/${id}`);
}

async function reviewPriceEvidence(id: string, evidenceId: number, form: FormData) {
  "use server";
  await requireUser("buyerWork");
  const action = formText(form, "action");
  const response = await staffDeal(`/${id}/price-evidence/${evidenceId}/review`, {
    action, expected_version: Number(form.get("expected_version")), note: formText(form, "note"),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok) {
    const error = typeof result?.detail === "string" ? result.detail : "Could not review price evidence.";
    redirect(`/console/buyer-conversations/${id}?${new URLSearchParams({ error: sealNotice(error.slice(0, 240)) })}`);
  }
  redirect(`/console/buyer-conversations/${id}`);
}

async function bookShipment(id: string, reference: string, form: FormData) {
  "use server";
  await saveDeal("staff", id, "/shipments", {
    quote_reference: reference, booking_number: formText(form, "booking_number"),
    origin_hub: formText(form, "origin_hub"), confirmed_on: formText(form, "confirmed_on"),
    evidence_reference: formText(form, "evidence_reference"),
  });
}

async function reviewDocument(id: string, form: FormData) {
  "use server";
  await requireUser("buyerDocumentReview");
  const document = formText(form, "document_id");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(document)) notFound();
  await saveDeal("staff", id, `/documents/${document}/review`, {
    decision: formText(form, "decision"),
    expected_review_id: Number(form.get("review_id")) || null,
    note: formText(form, "note"),
  });
}

export default async function StaffConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser("buyerConversation");
  const { id } = await params;
  if (!validDealId(id)) notFound();
  const priceResponsePromise = permits(user.role, "buyerWork") ? staffDeal(`/${id}/price-evidence`).catch(() => null) : Promise.resolve(null);
  const [response, query, priceResponse] = await Promise.all([staffDeal("/" + id).catch(() => null), searchParams, priceResponsePromise]);
  if (response?.status === 404) notFound();
  const deal = response?.ok ? await response.json() as Deal : null;
  const priceData = priceResponse?.ok ? await priceResponse.json() as { items: BuyerPriceEvidenceItem[]; approved_buyer_documents: { id: string; name: string; created_at: string }[] } : null;
  const failure: LoadFailure | null = deal ? null : {
    status: response?.status ?? 0,
    kind: !response ? "unreachable" : response.status === 401 ? "signin" : response.status === 403 ? "forbidden" : "error",
    detail: response ? "The server did not return this conversation." : "No answer from the server.",
  };
  return <>
    <Breadcrumbs items={[{ label: "Conversations", href: "/console/buyer-conversations" }, { label: id }]} />
    <PageHead title={id} sub={deal?.company}>
      {deal && <StatusBadge status={deal.state} />}
      <Link className="btn btn-line" href="/console/admin/agents/buyer-matching">Open Buyer Match Assistant</Link>
      {user.role !== "supplier_manager" && <Link className="btn btn-line" href={`/console/admin/agents/buyer-rfq?rfq=${id}`}>Open RFQ Triage</Link>}
    </PageHead>
    {query.error && <Notice tone="bad">{readNotice(query.error)}</Notice>}
    {deal ? <>
      {deal.assignees && <Panel className="mb-5 p-4"><form action={assign.bind(null, id)} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">Assigned staff<select className="field" name="user_id" defaultValue={deal.staff_id ?? ""}>
          <option value="">Unassigned</option>{deal.assignees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="btn btn-line">Save assignment</button>
      </form></Panel>}
      <div className="mb-5"><DealConversation deal={deal} isStaff message={message.bind(null, id)} appointment={appointment.bind(null, id)} cancel={cancel.bind(null, id)} /></div>
      {permits(user.role, "buyerWork") && <BuyerPriceEvidence items={priceData?.items ?? []} loadFailed={!priceData}
        documents={priceData?.approved_buyer_documents ?? []}
        record={recordPriceEvidence.bind(null, id)} review={reviewPriceEvidence.bind(null, id)} />}
      <section className="mb-5 grid gap-3" aria-label="Quotation to buyer">
        <h2 className="text-lg font-medium">Quotation to buyer</h2>
        {deal.can_publish_quote && <Panel className="p-4"><form action={publish.bind(null, id)} className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">Approved export quote number<input type="number" name="export_id" className="field" min={1} required /></label>
          <button className="btn btn-line">Publish quotation to buyer</button>
        </form></Panel>}
        {dealQuotes(deal).map((quote) => <BuyerQuoteCard key={quote.reference} quote={quote} />)}
        {!dealQuotes(deal).length && <p className="text-sm text-stone">No quotation has been published to the buyer yet.</p>}
      </section>
      <ShipmentBookings deal={deal} book={bookShipment.bind(null, id)} update={publishDelivery.bind(null, id)} />
      <CustomerDelivery deal={deal} share={share.bind(null, id)} update={publishDelivery.bind(null, id)}
        review={permits(user.role, "buyerDocumentReview") ? reviewDocument.bind(null, id) : undefined} />
    </> : <ErrorState what="This conversation" failure={failure!} />}
  </>;
}
