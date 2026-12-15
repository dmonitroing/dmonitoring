import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { signOut } from "@/app/actions";
import { createMonitor, deleteMonitor } from "@/app/dashboard/actions";
import { PLAN_DETAILS } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import { ServiceStatusChart } from "@/app/components/ServiceStatusChart";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [{ error, notice }, monitors, user] = await Promise.all([
    searchParams,
    prisma.monitor.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        checks: {
          orderBy: { checkedAt: "desc" },
          take: 24,
        },
      },
    }),
    prisma.user.findUniqueOrThrow({
      where: { id: session.id },
      select: { plan: true },
    }),
  ]);
  const monitorLimit = PLAN_DETAILS[user.plan].monitorLimit;
  const upMonitors = monitors.filter((monitor) => monitor.status === "UP").length;
  const downMonitors = monitors.filter((monitor) => monitor.status === "DOWN").length;
  const unknownMonitors = monitors.filter((monitor) => monitor.status === "UNKNOWN").length;

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          <a href="/pricing">Pricing</a>
          <a href="/dashboard/profile">Profile</a>
          {session.role === "ADMIN" && <a href="/admin">Admin</a>}
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <h1>Good to see you, {session.name}</h1>
            <p>Keep an eye on your websites and servers.</p>
          </div>
        </header>
        <section className="dashboard-grid dashboard-summary-grid">
          <article className="panel">
            <span>Monitors</span>
            <strong>{monitors.length} / {monitorLimit}</strong>
          </article>
          <article className="panel"><span>Up</span><strong>{upMonitors}</strong></article>
          <article className="panel"><span>Down</span><strong>{downMonitors}</strong></article>
          <article className="panel"><span>Unknown</span><strong>{unknownMonitors}</strong></article>
          <article className="panel">
            <span>Subscription plan</span>
            <strong>{PLAN_DETAILS[user.plan].label}</strong>
            <a className="panel-link" href="/pricing">Manage plan</a>
          </article>
        </section>

        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <section className="monitor-section">
          <div className="section-heading">
            <div>
              <h2>Add a monitor</h2>
              <p>{PLAN_DETAILS[user.plan].label} plan includes up to {monitorLimit} websites or servers.</p>
            </div>
            <span className="badge">{Math.max(0, monitorLimit - monitors.length)} slots available</span>
          </div>
          {monitors.length < monitorLimit ? (
            <form action={createMonitor} className="monitor-form">
              <label className="field">
                Monitor name
                <input name="name" required maxLength={80} placeholder="Production website" />
              </label>
              <label className="field">
                Website URL or server IP/hostname
                <input name="target" required maxLength={2048} placeholder="https://example.com or 203.0.113.10" />
              </label>
              <label className="field">
                Check type
                <select name="checkType" defaultValue="HTTP">
                  <option value="HTTP">HTTP / HTTPS</option>
                  <option value="TCP">TCP port</option>
                  <option value="ICMP">ICMP ping</option>
                  <option value="MAIL">Mail server</option>
                  <option value="CUSTOM">Custom output</option>
                </select>
              </label>
              <label className="field">
                Check interval (seconds)
                {user.plan === "FREE" ? (
                  <>
                    <input type="number" value={900} disabled />
                    <input type="hidden" name="checkIntervalSeconds" value={900} />
                    <span className="field-help">Free plan checks every 15 minutes.</span>
                  </>
                ) : (
                  <input name="checkIntervalSeconds" type="number" min={10} max={86400} defaultValue={900} />
                )}
              </label>
              <label className="field">
                Expected custom output
                <input name="customExpectedOutput" maxLength={4096} placeholder='Required only for "Custom output"' />
              </label>
              <label className="field">
                TCP port (for IP/hostname checks)
                <input name="port" type="number" min={1} max={65535} defaultValue={443} />
              </label>
              <label className="field">
                Telegram chat ID (optional)
                <input name="telegramChatId" inputMode="numeric" placeholder="123456789" />
              </label>
              <label className="checkbox-field">
                <input name="notifyEmail" type="checkbox" defaultChecked />
                Email me when this monitor goes down or recovers
              </label>
              <button className="button" type="submit">Add monitor</button>
            </form>
          ) : (
            <p className="limit-message">
              You have reached the {monitorLimit}-monitor {PLAN_DETAILS[user.plan].label} plan limit.
            </p>
          )}
        </section>

        <section className="monitor-section">
          <div className="section-heading">
            <div>
              <h2>Your monitors</h2>
              <p>Checks run automatically once a minute.</p>
            </div>
          </div>
          {monitors.length === 0 ? (
            <div className="empty-state">No monitors yet. Add a website or server above to get started.</div>
          ) : (
            <div className="monitor-list">
              {monitors.map((monitor) => (
                (() => {
                  const checks = [...monitor.checks].reverse();
                  const uptime = checks.length
                    ? Math.round((checks.filter((check) => check.status === "UP").length / checks.length) * 100)
                    : null;
                  return (
                <article className="monitor-card" key={monitor.id}>
                  <div className="monitor-details">
                    <div className="monitor-title">
                      <h3><a href={`/dashboard/monitors/${monitor.id}`}>{monitor.name}</a></h3>
                      <span className={`status-badge ${monitor.status.toLowerCase()}`}>{monitor.status}</span>
                    </div>
                    <p>{monitor.target}{monitor.port ? `:${monitor.port}` : ""}</p>
                    <span className="monitor-meta">
                      {monitor.lastCheckedAt
                        ? `Last checked ${monitor.lastCheckedAt.toLocaleString()}`
                        : "Waiting for first check"}
                      {monitor.responseTimeMs !== null ? ` · ${monitor.responseTimeMs} ms` : ""}
                      {monitor.statusCode !== null ? ` · HTTP ${monitor.statusCode}` : ""}
                    </span>
                    {monitor.lastError && <p className="monitor-error">{monitor.lastError}</p>}
                  </div>
                  <div className="monitor-mini-history" aria-label={`${uptime ?? 0}% uptime for ${monitor.name}`}>
                    <div className="uptime-chart monitor-uptime-chart">
                      <ServiceStatusChart
                        checks={checks.map((check) => ({
                          ...check,
                          checkedAt: check.checkedAt.toISOString(),
                        }))}
                        label={`${uptime ?? 0}% uptime for ${monitor.name}`}
                      />
                    </div>
                    <div className="monitor-history-meta">
                      <strong>{uptime === null ? "No data" : `${uptime}% uptime`}</strong>
                      <span>last 24 checks</span>
                    </div>
                  </div>
                  <a className="table-action" href={`/dashboard/monitors/${monitor.id}`}>
                    Details / edit
                  </a>
                  <form action={deleteMonitor}>
                    <input type="hidden" name="id" value={monitor.id} />
                    <button className="table-action" type="submit">Remove</button>
                  </form>
                </article>
                  );
                })()
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
