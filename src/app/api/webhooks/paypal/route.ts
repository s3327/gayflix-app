import { NextResponse } from "next/server";
import { processPayPalWebhookEvent } from "@/lib/member-subscription";
import {
  isPayPalConfigured,
  verifyPayPalWebhookSignature,
  type PayPalWebhookEvent,
} from "@/lib/paypal";

export async function POST(request: Request) {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID?.trim();
  if (!isPayPalConfigured() || !webhookId) {
    return NextResponse.json(
      { error: "PayPal webhook is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const valid = await verifyPayPalWebhookSignature(request.headers, rawBody);
  if (!valid) {
    return NextResponse.json(
      { error: "Invalid PayPal webhook signature." },
      { status: 400 }
    );
  }

  let event: PayPalWebhookEvent;
  try {
    event = JSON.parse(rawBody) as PayPalWebhookEvent;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON webhook payload." },
      { status: 400 }
    );
  }

  try {
    await processPayPalWebhookEvent(event);
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[paypal-webhook] failed:", (err as Error)?.message ?? err);
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
