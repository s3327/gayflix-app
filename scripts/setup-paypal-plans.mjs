// Creates the "Gayflix Premium" product and 4 recurring billing plans in PayPal.
//
//   npm run paypal:setup-plans
//
// Reads PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, and optional PAYPAL_ENV ("live"
// or "sandbox", defaults to "sandbox") from the environment or .env / .env.local.
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const clientId = process.env.PAYPAL_CLIENT_ID?.trim();
const clientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
const isLive = process.env.PAYPAL_ENV?.trim().toLowerCase() === "live";
const baseUrl = isLive
  ? "https://api-m.paypal.com"
  : "https://api-m.sandbox.paypal.com";

if (!clientId || !clientSecret) {
  console.error("Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in .env.local first.");
  process.exit(1);
}

const PLANS = [
  { envKey: "PAYPAL_PLAN_1M", name: "Gayflix Premium - 1 Month", interval_unit: "MONTH", interval_count: 1, value: "9.99" },
  { envKey: "PAYPAL_PLAN_3M", name: "Gayflix Premium - 3 Months", interval_unit: "MONTH", interval_count: 3, value: "26.99" },
  { envKey: "PAYPAL_PLAN_6M", name: "Gayflix Premium - 6 Months", interval_unit: "MONTH", interval_count: 6, value: "44.99" },
  { envKey: "PAYPAL_PLAN_1Y", name: "Gayflix Premium - 1 Year", interval_unit: "YEAR", interval_count: 1, value: "71.99" },
];

async function main() {
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenRes = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!tokenRes.ok) {
    throw new Error(`OAuth failed (${tokenRes.status}): ${await tokenRes.text()}`);
  }
  const { access_token: token } = await tokenRes.json();

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  console.log(`Creating product on PayPal (${isLive ? "LIVE" : "SANDBOX"})...`);
  const productRes = await fetch(`${baseUrl}/v1/catalogs/products`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Gayflix Premium",
      description: "Ad-free streaming membership for Gayflix",
      type: "SERVICE",
      category: "ONLINE_SERVICES",
    }),
  });
  if (!productRes.ok) {
    throw new Error(`Product create failed (${productRes.status}): ${await productRes.text()}`);
  }
  const product = await productRes.json();
  console.log(`Product created: ${product.id}\n`);

  const lines = [];
  for (const plan of PLANS) {
    const planRes = await fetch(`${baseUrl}/v1/billing/plans`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        product_id: product.id,
        name: plan.name,
        description: `${plan.name} ($${plan.value} USD)`,
        status: "ACTIVE",
        billing_cycles: [
          {
            frequency: {
              interval_unit: plan.interval_unit,
              interval_count: plan.interval_count,
            },
            tenure_type: "REGULAR",
            sequence: 1,
            total_cycles: 0,
            pricing_scheme: {
              fixed_price: {
                value: plan.value,
                currency_code: "USD",
              },
            },
          },
        ],
        payment_preferences: {
          auto_bill_outstanding: true,
          payment_failure_threshold: 3,
        },
      }),
    });
    if (!planRes.ok) {
      throw new Error(`Plan ${plan.envKey} failed (${planRes.status}): ${await planRes.text()}`);
    }
    const created = await planRes.json();
    lines.push(`${plan.envKey}=${created.id}`);
  }

  console.log("Add these to .env.local and Vercel:\n");
  console.log(lines.join("\n"));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
