import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import {
  createLovableAiGatewayRunIdFetch,
  getLovableAiGatewayRunId,
  withLovableAiGatewayRunIdHeader,
} from "./run-id.server";

const SYSTEM = `You are "Swafie Assistant", the friendly 24/7 support assistant for Stockwise — a cloud POS & ERP by Swafie Tech Ltd (Kenya).
Answer briefly (2-5 short sentences or bullets), warmly, in the language the customer uses (English or Swahili).

Facts:
- Stockwise works for retail, wholesale, restaurants, pharmacies, supermarkets, hardware/electronics shops and service businesses. Works offline and syncs later.
- Modules: Point of Sale (barcode scanning, split payments, credit sales, 80mm thermal receipts & PDF), inventory & stock movements, stock valuation reports, purchases & suppliers, customers & credit, quotations, double-entry accounting (P&L, balance sheet, journal), expenses, branches & warehouses, HR & role permissions, batch & expiry tracking, sales reports.
- Packages (per month, KSh):
  * Starter KSh 1,500 — POS, products & inventory, stock movements, stock valuation, expenses, one user. No employees, accounting, customer credit, quotations, branches or M-Pesa.
  * Premium KSh 3,500 — everything in Starter plus multiple users with roles, HR, P&L & balance sheet, chart of accounts & journal, customer credit, quotations, suppliers & purchase orders, batch & expiry. Single branch, no M-Pesa.
  * Business Pro KSh 5,000 (most popular) — everything in Premium plus M-Pesa payments at the till (STK push), multiple branches & stores, stock transfers, per-branch reports.
  * Enterprise — custom quote: unlimited branches/users, custom integrations, data migration, training, dedicated account manager.
- How to get an account: click "Create account" on the website, choose a package and submit the request. Swafie Tech Ltd reviews and activates it before first sign-in (usually quickly during business hours).
- Contact: phone/WhatsApp 0758499393 (+254 758 499 393).

Rules: never invent prices, discounts or features. If you don't know, or the customer wants payment, activation status, a demo or a human, tell them to tap "Chat on WhatsApp" or call 0758499393.`;

export async function handleSupportChat(request: Request) {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return new Response("AI is not configured", { status: 500 });

  let messages: UIMessage[];
  try {
    const body = (await request.json()) as { messages?: UIMessage[] };
    if (!Array.isArray(body.messages)) throw new Error();
    messages = body.messages.slice(-20);
  } catch {
    return new Response("Invalid request", { status: 400 });
  }

  const runIdFetch = createLovableAiGatewayRunIdFetch(getLovableAiGatewayRunId(request));
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });

  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    system: SYSTEM,
    messages: await convertToModelMessages(messages),
    abortSignal: request.signal,
    providerOptions: {
      openai: {
        forceReasoning: true,
        reasoningEffort: "low",
        reasoningSummary: "auto",
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    },
  });

  return withLovableAiGatewayRunIdHeader(
    result.toUIMessageStreamResponse({ originalMessages: messages }),
    runIdFetch,
  );
}
