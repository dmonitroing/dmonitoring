import Link from "next/link";
import { redirect } from "next/navigation";
import { SubscriptionPlan } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { PLAN_DETAILS } from "@/lib/plans";
import { completeDemoCheckout } from "@/app/checkout/actions";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ plan: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { plan: planParam } = await params;
  const plan =
    planParam === "pro"
      ? SubscriptionPlan.PRO
      : planParam === "business"
        ? SubscriptionPlan.BUSINESS
        : null;
  if (!plan) redirect("/pricing");

  const details = PLAN_DETAILS[plan];
  const tax = 0;
  const total = details.price + tax;

  return (
    <main className="checkout-page">
      <nav className="checkout-nav">
        <Link className="brand" href="/">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <Link className="text-link" href="/pricing">Cancel checkout</Link>
      </nav>

      <div className="checkout-layout">
        <section className="checkout-form-card">
          <Link className="back-link" href="/pricing">← Back to plans</Link>
          <h1>Complete your upgrade</h1>
          <p className="checkout-subtitle">Demo checkout — no real charge will be made.</p>

          <form action={completeDemoCheckout} className="checkout-form">
            <input type="hidden" name="plan" value={plan} />

            <fieldset className="payment-method">
              <legend>Payment method</legend>
              <label className="payment-option payment-option-selected">
                <input type="radio" name="payment" value="card" defaultChecked />
                <span className="payment-option-icon">▣</span>
                <span>
                  <strong>Card</strong>
                  <small>Visa, Mastercard, American Express</small>
                </span>
              </label>
            </fieldset>

            <div className="card-fields">
              <label className="field">
                Name on card
                <input name="cardName" type="text" autoComplete="cc-name" defaultValue={session.name} required />
              </label>
              <label className="field card-number-field">
                Card number
                <input name="cardNumber" inputMode="numeric" placeholder="4242 4242 4242 4242" required />
              </label>
              <label className="field">
                Expiration
                <input name="expiry" inputMode="numeric" placeholder="MM / YY" required />
              </label>
              <label className="field">
                CVC
                <input name="cvc" inputMode="numeric" placeholder="123" required />
              </label>
            </div>

            <button className="button checkout-button" type="submit">
              Pay ${total} and upgrade
            </button>
            <p className="checkout-security">🔒 Secure demo payment · Card details are not stored</p>
          </form>
        </section>

        <aside className="order-summary">
          <h2>Order summary</h2>
          <div className="summary-plan">
            <div className="summary-plan-icon">{details.label.slice(0, 1)}</div>
            <div>
              <strong>DMonitoring {details.label}</strong>
              <span>Monthly subscription</span>
            </div>
          </div>
          <ul>
            {details.features.slice(0, 4).map((feature) => (
              <li key={feature}><span>✓</span>{feature}</li>
            ))}
          </ul>
          <div className="summary-row"><span>Subtotal</span><strong>${details.price}.00</strong></div>
          <div className="summary-row"><span>Tax</span><strong>${tax}.00</strong></div>
          <div className="summary-total"><span>Total due today</span><strong>${total}.00</strong></div>
        </aside>
      </div>
    </main>
  );
}
