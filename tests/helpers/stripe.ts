import type Stripe from "stripe";

/**
 * 決済のテスト用の代役（通信はしない）。支払い・利用枠の確保・取消・返金を、Stripe と同じ決まりで動かす。
 *  - 返金は請求額まで。超える分や、返金済みの支払いへの返金は断る
 *  - 同じ idempotencyKey の依頼は1回だけ行い、2回目以降は最初の結果を返す
 *  - 手数料は 3.6%
 */
type Intent = {
  id: string;
  object: "payment_intent";
  status: Stripe.PaymentIntent.Status;
  amount: number;
  amount_received: number;
  capture_method: string;
  client_secret: string;
  created: number;
  metadata: Record<string, string>;
  charge: { created: number; refunded: number } | null;
};

type Method = "create" | "retrieve" | "capture" | "cancel" | "refund";

class FakeStripeError extends Error {
  constructor(
    readonly type: string,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

const seconds = () => Math.floor(Date.now() / 1000);

export function fakeStripe() {
  const intents = new Map<string, Intent>();
  const refunds: { intentId: string; amount: number }[] = [];
  const calls: Method[] = [];
  /** 次に呼ばれたときの失敗。after は、Stripe 側では処理が済んだのに応答だけが届かない場合 */
  const failures: { method: Method; when: "before" | "after" }[] = [];

  const done = new Map<string, unknown>();
  const run = async <T>(method: Method, work: () => T, options?: Stripe.RequestOptions): Promise<T> => {
    calls.push(method);
    const index = failures.findIndex((f) => f.method === method);
    const failure = index >= 0 ? failures.splice(index, 1)[0] : null;
    if (failure?.when === "before") throw new FakeStripeError("StripeConnectionError", undefined, "connection lost (test)");
    const key = options?.idempotencyKey;
    const result = key && done.has(key) ? (done.get(key) as T) : work();
    if (key) done.set(key, result);
    if (failure?.when === "after") throw new FakeStripeError("StripeConnectionError", undefined, "no response (test)");
    return result;
  };
  const find = (id: string) => {
    const pi = intents.get(id);
    if (!pi) throw new FakeStripeError("StripeInvalidRequestError", "resource_missing", `No such payment_intent: ${id}`);
    return pi;
  };
  const view = (pi: Intent) => {
    const { charge, ...rest } = pi;
    const fee = Math.round(pi.amount * 0.036);
    return {
      ...rest,
      latest_charge: charge && {
        id: `ch_${pi.id}`,
        object: "charge",
        created: charge.created,
        amount: pi.amount,
        amount_captured: pi.amount_received,
        amount_refunded: charge.refunded,
        refunded: charge.refunded > 0 && charge.refunded >= pi.amount_received,
        balance_transaction: pi.status === "succeeded" ? { id: "txn_1", object: "balance_transaction", fee, net: pi.amount - fee } : null,
      },
    } as unknown as Stripe.PaymentIntent;
  };
  const addRefund = (pi: Intent, amount: number) => {
    pi.charge!.refunded += amount;
    refunds.push({ intentId: pi.id, amount });
  };

  const stripe = {
    paymentIntents: {
      create: (params: Stripe.PaymentIntentCreateParams, options?: Stripe.RequestOptions) =>
        run("create", () => {
          const id = `pi_test_${intents.size + 1}`;
          const pi: Intent = {
            id,
            object: "payment_intent",
            status: "requires_payment_method",
            amount: params.amount,
            amount_received: 0,
            capture_method: params.capture_method ?? "automatic",
            client_secret: `${id}_secret`,
            created: seconds(),
            metadata: { ...(params.metadata as Record<string, string>) },
            charge: null,
          };
          intents.set(id, pi);
          return view(pi);
        }, options),
      retrieve: (id: string) => run("retrieve", () => view(find(id))),
      capture: (id: string) =>
        run("capture", () => {
          const pi = find(id);
          if (pi.status !== "requires_capture") throw new FakeStripeError("StripeInvalidRequestError", "payment_intent_unexpected_state", pi.status);
          pi.status = "succeeded";
          pi.amount_received = pi.amount;
          return view(pi);
        }),
      cancel: (id: string) =>
        run("cancel", () => {
          const pi = find(id);
          if (pi.status === "succeeded" || pi.status === "canceled") {
            throw new FakeStripeError("StripeInvalidRequestError", "payment_intent_unexpected_state", pi.status);
          }
          pi.status = "canceled";
          return view(pi);
        }),
    },
    refunds: {
      create: (params: Stripe.RefundCreateParams, options?: Stripe.RequestOptions) =>
        run("refund", () => {
          const pi = find(String(params.payment_intent));
          const left = pi.amount_received - (pi.charge?.refunded ?? 0);
          if (left <= 0) throw new FakeStripeError("StripeInvalidRequestError", "charge_already_refunded", "Charge has already been refunded.");
          const amount = params.amount ?? left;
          if (amount > left) throw new FakeStripeError("StripeInvalidRequestError", undefined, "Refund amount is greater than unrefunded amount on charge");
          addRefund(pi, amount);
          return { id: `re_${refunds.length}`, object: "refund", amount, status: "succeeded" };
        }, options),
    },
  } as unknown as Stripe;

  return {
    stripe,
    intents,
    refunds,
    calls,
    /** ゲストがカードでの支払いを済ませた状態にする */
    pay(id: string) {
      const pi = find(id);
      pi.charge = { created: seconds(), refunded: 0 };
      if (pi.capture_method === "manual") pi.status = "requires_capture";
      else {
        pi.status = "succeeded";
        pi.amount_received = pi.amount;
      }
    },
    /** Stripe の画面など、サイトの外で行われた返金 */
    refundOutside: (id: string, amount: number) => addRefund(find(id), amount),
    failNext(method: Method, times = 1, when: "before" | "after" = "before") {
      for (let i = 0; i < times; i++) failures.push({ method, when });
    },
    refundedTotal: (id: string) => refunds.filter((r) => r.intentId === id).reduce((sum, r) => sum + r.amount, 0),
  };
}

export type FakeStripe = ReturnType<typeof fakeStripe>;
