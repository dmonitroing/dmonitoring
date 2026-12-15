import Link from "next/link";

export default function Home() {
  return (
    <main className="site-shell">
      <nav className="nav">
        <Link className="brand" href="/" aria-label="DMonitoring home">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <div className="nav-actions">
          <a className="text-link" href="/pricing">Pricing</a>
          <a className="text-link" href="/sign-in">Sign in</a>
          <a className="button button-small" href="/sign-up">Create account</a>
        </div>
      </nav>

      <section className="hero">
        <div className="eyebrow">Infrastructure visibility, 24/7</div>
        <h1>Know when your systems need you.</h1>
        <p className="hero-copy">
          Monitor websites, servers, cloud services, and important accounts from one clear,
          reliable control panel.
        </p>
        <div className="hero-actions">
          <a className="button" href="/sign-up">Start monitoring</a>
          <a className="button button-secondary" href="/sign-in">Open dashboard</a>
        </div>
      </section>

      <section className="status-card" aria-label="Monitoring overview">
        <div className="status-header">
          <div><span className="status-dot" />All systems operational</div>
          <span>Live overview</span>
        </div>
        <div className="metrics">
          <div><strong>99.99%</strong><span>Availability</span></div>
          <div><strong>42 ms</strong><span>Response time</span></div>
          <div><strong>24/7</strong><span>Active checks</span></div>
        </div>
      </section>

      <section className="features">
        <article>
          <span className="feature-number">01</span>
          <h2>Website & server uptime</h2>
          <p>HTTP, HTTPS, ping, and network checks keep critical endpoints visible.</p>
        </article>
        <article>
          <span className="feature-number">02</span>
          <h2>Fast alerts</h2>
          <p>Receive notifications through email and your preferred communication tools.</p>
        </article>
        <article>
          <span className="feature-number">03</span>
          <h2>Clear reporting</h2>
          <p>Review response times, incidents, and availability trends in one place.</p>
        </article>
      </section>
    </main>
  );
}
