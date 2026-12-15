import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { PublicStatusPanel } from "@/app/components/PublicStatusPanel";

export default async function Home() {
  const [publicMonitors, session] = await Promise.all([
    prisma.publicMonitor.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        checks: {
          orderBy: { checkedAt: "desc" },
          take: 24,
        },
      },
    }),
    getSession(),
  ]);
  const upCount = publicMonitors.filter((monitor) => monitor.status === "UP").length;
  const downCount = publicMonitors.filter((monitor) => monitor.status === "DOWN").length;
  const averageResponse =
    publicMonitors.filter((monitor) => monitor.responseTimeMs !== null).reduce(
      (total, monitor) => total + (monitor.responseTimeMs ?? 0),
      0,
    ) / Math.max(1, publicMonitors.filter((monitor) => monitor.responseTimeMs !== null).length);

  return (
    <main className="site-shell">
      <nav className="nav">
        <Link className="brand" href="/" aria-label="DMonitoring home">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <div className="nav-actions">
          <a className="text-link" href="/pricing">Pricing</a>
          {session ? (
            <a className="button button-small" href="/dashboard">Dashboard</a>
          ) : (
            <>
              <a className="text-link" href="/sign-in">Sign in</a>
              <a className="button button-small" href="/sign-up">Create account</a>
            </>
          )}
        </div>
      </nav>

      <section className="hero">
        <div className="hero-copy-wrap">
          <div className="eyebrow">Infrastructure visibility, 24/7</div>
          <h1>Know when your systems need you.</h1>
          <p className="hero-copy">
            Monitor websites, servers, cloud services, and important accounts from one clear,
            reliable control panel.
          </p>
          <div className="hero-actions">
            {session ? (
              <a className="button" href="/dashboard">Open dashboard</a>
            ) : (
              <>
                <a className="button" href="/sign-up">Start monitoring</a>
                <a className="button button-secondary" href="/sign-in">Open dashboard</a>
              </>
            )}
          </div>
        </div>
        <section className="status-card" aria-label="Monitoring overview">
          <div className="status-header">
            <div><span className="status-dot" />All systems operational</div>
            <span>Live overview</span>
          </div>
          <div className="metrics">
            <div><strong>{publicMonitors.length ? `${Math.round((upCount / publicMonitors.length) * 100)}%` : "—"}</strong><span>Availability</span></div>
            <div><strong>{publicMonitors.length ? `${Math.round(averageResponse)} ms` : "—"}</strong><span>Response time</span></div>
            <div><strong>{downCount ? `${downCount} down` : "24/7"}</strong><span>Active checks</span></div>
          </div>
        </section>
      </section>

      <section className="public-status-section" aria-labelledby="public-status-title">
        <PublicStatusPanel
          initialMonitors={publicMonitors.map((monitor) => ({
            id: monitor.id,
            name: monitor.name,
            target: monitor.target,
            iconUrl: monitor.iconUrl,
            status: monitor.status,
            responseTimeMs: monitor.responseTimeMs,
            checks: monitor.checks.map((check) => ({
              id: check.id,
              status: check.status,
              responseTimeMs: check.responseTimeMs,
              checkedAt: check.checkedAt.toISOString(),
            })),
          }))}
        />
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
