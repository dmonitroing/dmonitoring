import Link from "next/link";
import { SubscriptionPlan } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { PLAN_DETAILS } from "@/lib/plans";

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [session, { error }] = await Promise.all([getSession(), searchParams]);
  const plans = [
    SubscriptionPlan.FREE,
    SubscriptionPlan.PRO,
    SubscriptionPlan.BUSINESS,
  ];

  return (
    <main className="pricing-page">
      <nav className="pricing-nav">
        <Link className="brand" href="/">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <div className="nav-actions">
          {session ? (
            <Link className="button button-small button-secondary" href="/dashboard">Dashboard</Link>
          ) : (
            <>
              <Link className="text-link" href="/sign-in">Sign in</Link>
              <Link className="button button-small" href="/sign-up">Create account</Link>
            </>
          )}
        </div>
      </nav>

      <section className="pricing-heading">
        <div className="eyebrow">Simple, transparent pricing</div>
        <h1>Monitoring that grows with you.</h1>
        <p>Choose the coverage your infrastructure needs. Upgrade or change plans anytime.</p>
      </section>

      {error && <p className="error-box pricing-error">{error}</p>}

      <section className="pricing-grid" aria-label="Subscription plans">
        {plans.map((plan) => {
          const details = PLAN_DETAILS[plan];
          const isPopular = plan === SubscriptionPlan.PRO;

          return (
            <article className={`pricing-card${isPopular ? " pricing-card-popular" : ""}`} key={plan}>
              {isPopular && <span className="popular-label">Most popular</span>}
              <div className="pricing-card-header">
                <h2>{details.label}</h2>
                <p>{details.description}</p>
              </div>
              <div className="price">
                {details.price === 0 ? (
                  <strong>$0</strong>
                ) : (
                  <><strong>${details.price}</strong><span>/ month</span></>
                )}
              </div>
              <ul className="feature-list">
                {details.features.map((feature) => (
                  <li key={feature}><span aria-hidden="true">✓</span>{feature}</li>
                ))}
              </ul>
              {plan === SubscriptionPlan.FREE ? (
                <Link className="pricing-button pricing-button-secondary" href={session ? "/dashboard" : "/sign-up"}>
                  {session ? "Current plan" : "Get started"}
                </Link>
              ) : (
                <Link className="pricing-button" href={`/checkout/${plan.toLowerCase()}`}>
                  Choose {details.label}
                </Link>
              )}
            </article>
          );
        })}
      </section>
    </main>
  );
}
