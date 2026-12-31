import { backendBase } from "@/lib/trade/backend-proxy";
import { forwardWebhook } from "@/lib/trade/webhook-forward";

/** Resend reports here what happened to an email. Public on purpose: the backend accepts only a valid signature. */
export const POST = (req: Request) => forwardWebhook(req, `${backendBase("stock")}/api/v1/stock-hooks/resend`);
