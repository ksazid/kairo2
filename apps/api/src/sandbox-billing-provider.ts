import { asObject, providerId } from "./sandbox-billing-event";

export const workspaceKey = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export type SandboxBillingConfig = {
  key: string;
  price: string;
  webhookSecret: string;
  workspaceIds: ReadonlySet<string>;
  returnOrigin: string;
};

export function sandboxBillingConfig(env: NodeJS.ProcessEnv): SandboxBillingConfig | null {
  if (env.KAIRO_SANDBOX_BILLING !== "true") return null;
  const key = env.KAIRO_STRIPE_TEST_KEY ?? "";
  const price = providerId(env.KAIRO_STRIPE_TEST_PRICE, "price");
  const webhookSecret = env.KAIRO_STRIPE_TEST_WEBHOOK_SECRET ?? "";
  const ids = (env.KAIRO_SANDBOX_BILLING_WORKSPACES ?? "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  const url = safeOrigin(env.KAIRO_SANDBOX_BILLING_RETURN_ORIGIN, env.NODE_ENV);
  if (!/^(?:sk|rk)_test_[A-Za-z0-9_]{8,}$/.test(key) || !price ||
    !/^whsec_[A-Za-z0-9_]{8,}$/.test(webhookSecret) || !ids.length ||
    !ids.every(id => workspaceKey.test(id)) || !url) return null;
  return { key, price, webhookSecret, workspaceIds: new Set(ids), returnOrigin: url };
}

function safeOrigin(input: string | undefined, env: string | undefined) {
  try {
    const url = new URL(input ?? "");
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    if (url.protocol === "https:" && url.hostname === "kairo-two-plum.vercel.app" && !url.port) return url.origin;
    if (env !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) return url.origin;
    return null;
  } catch { return null; }
}

export type Checkout = { id: string; state: "open" | "complete" | "expired"; url: string | null };
export type Subscription = {
  id: string; customer: string; workspaceId: string; attempt: string;
  state: "active" | "past_due" | "canceled" | "pending";
  paidThrough: Date | null; cancelAtPeriodEnd: boolean;
};
export interface SandboxBillingProvider {
  createCheckout(workspaceId: string, attempt: string): Promise<Checkout>;
  checkout(id: string): Promise<Checkout>;
  subscription(id: string): Promise<Subscription>;
  portal(customer: string, workspaceId: string): Promise<string>;
}

export class StripeSandboxBillingProvider implements SandboxBillingProvider {
  constructor(private readonly config: SandboxBillingConfig, private readonly transport = fetch) {}

  async createCheckout(workspaceId: string, attempt: string) {
    const back = this.backToSettings(workspaceId);
    return this.checkoutView(await this.request("/checkout/sessions", new URLSearchParams({
      mode: "subscription", success_url: back, cancel_url: back,
      "payment_method_types[0]": "card", "line_items[0][price]": this.config.price,
      "line_items[0][quantity]": "1", "metadata[kairo_workspace]": workspaceId,
      "metadata[kairo_attempt]": attempt, "subscription_data[metadata][kairo_workspace]": workspaceId,
      "subscription_data[metadata][kairo_attempt]": attempt,
    }), "kairo-sandbox-" + attempt));
  }
  async checkout(id: string) {
    const sessionId = providerId(id, "cs_test");
    if (!sessionId) throw new Error("Checkout identifier is invalid.");
    return this.checkoutView(await this.request("/checkout/sessions/" + sessionId), sessionId);
  }
  async subscription(id: string): Promise<Subscription> {
    const subscriptionId = providerId(id,"sub");
    if (!subscriptionId) throw new Error("Subscription identifier is invalid.");
    const path = "/subscriptions/" + subscriptionId + "?expand%5B%5D=latest_invoice";
    const sub = await this.request(path);
    const customer = providerId(sub.customer,"cus");
    const metadata = asObject(sub.metadata);
    const workspaceId = metadata?.kairo_workspace;
    const attempt = metadata?.kairo_attempt;
    const items = asObject(sub.items);
    const item = Array.isArray(items?.data) && items.data.length === 1 ? asObject(items.data[0]) : null;
    const price = asObject(item?.price);
    if (sub.object !== "subscription" || sub.id !== subscriptionId || !customer ||
        typeof workspaceId !== "string" || !workspaceKey.test(workspaceId) ||
        typeof attempt !== "string" || !workspaceKey.test(attempt) ||
        items?.has_more !== false || price?.id !== this.config.price || price?.livemode !== false || item?.quantity !== 1) {
      throw new Error("Sandbox subscription does not match the configured plan.");
    }
    const invoice = asObject(sub.latest_invoice);
    const end = sub.current_period_end;
    const paid = invoice?.livemode === false && invoice?.customer === customer &&
      invoice?.subscription === subscriptionId && invoice?.status === "paid" && invoice?.paid === true;
    const paidThrough = paid && typeof end === "number" && Number.isSafeInteger(end) &&
      end > 0 && end < 4_102_444_800 ? new Date(end * 1000) : null;
    const canceled = ["canceled","incomplete_expired"].includes(String(sub.status));
    const state = canceled ? "canceled" : sub.status === "active" && paidThrough ? "active" :
      ["past_due","unpaid","paused"].includes(String(sub.status)) || (sub.status === "active" && !paidThrough) ? "past_due" : "pending";
    return { id: subscriptionId, customer, workspaceId, attempt, state, paidThrough,
      cancelAtPeriodEnd: sub.cancel_at_period_end === true };
  }
  async portal(customer: string, workspaceId: string) {
    if (!providerId(customer, "cus")) throw new Error("Customer identifier is invalid.");
    const result = await this.request("/billing_portal/sessions", new URLSearchParams({customer,return_url:this.backToSettings(workspaceId)}));
    const url = trustedUrl(result.url,"billing.stripe.com");
    if (result.object !== "billing_portal.session" || result.customer !== customer || !url) throw new Error("Sandbox billing portal unavailable.");
    return url;
  }
  private checkoutView(result: Record<string,unknown>, expectedId?: string): Checkout {
    const id = providerId(result.id,"cs_test");
    const state = result.status;
    const url = trustedUrl(result.url,"checkout.stripe.com");
    if (result.object !== "checkout.session" || result.mode !== "subscription" || !id || (expectedId && id !== expectedId) ||
        (state !== "open" && state !== "complete" && state !== "expired") || (state === "open" && !url)) {
      throw new Error("Sandbox checkout returned an unexpected response.");
    }
    return { id, state, url };
  }
  private backToSettings(workspaceId: string) {
    const url = new URL("/settings", this.config.returnOrigin);
    url.searchParams.set("tab","workspace");
    url.searchParams.set("workspace",workspaceId);
    return url.href;
  }
  private async request(path: string, form?: URLSearchParams, idempotencyKey?: string) {
    const response = await this.transport("https://api.stripe.com/v1" + path, {
      method: form ? "POST" : "GET",
      headers: { authorization: "Bearer " + this.config.key, "stripe-version": "2024-06-20",
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
        ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      },
      ...(form ? {body:form.toString()} : {}),
      signal: AbortSignal.timeout(7000), redirect: "error",
    });
    if (!response.ok) throw new Error("Sandbox billing provider is temporarily unavailable.");
    const result = asObject(await response.json());
    if (!result || result.livemode !== false) throw new Error("Non-sandbox billing response rejected.");
    return result;
  }
}
function trustedUrl(input: unknown, hostname: string) {
  if (typeof input !== "string") return null;
  try {
    const url = new URL(input);
    return url.protocol === "https:" && url.hostname === hostname && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}
