import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateMonitor } from "@/app/dashboard/actions";

export default async function MonitorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [{ id }, { error, notice }] = await Promise.all([params, searchParams]);
  const monitor = await prisma.monitor.findFirst({
    where: { id, userId: session.id },
  });
  if (!monitor) notFound();

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          {session.role === "ADMIN" && <a href="/admin">Admin</a>}
          <a href="/dashboard">Dashboard</a>
          <a href="/dashboard/profile">Profile</a>
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <a className="back-link" href="/dashboard">← Your monitors</a>
            <h1>{monitor.name}</h1>
            <p>{monitor.target}{monitor.port ? `:${monitor.port}` : ""}</p>
          </div>
          <span className={`status-badge monitor-status ${monitor.status.toLowerCase()}`}>
            {monitor.status}
          </span>
        </header>

        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <section className="dashboard-grid monitor-status-grid">
          <article className="panel">
            <span>Last checked</span>
            <strong className="panel-value">
              {monitor.lastCheckedAt ? monitor.lastCheckedAt.toLocaleString() : "Not checked yet"}
            </strong>
          </article>
          <article className="panel">
            <span>Response time</span>
            <strong className="panel-value">
              {monitor.responseTimeMs === null ? "—" : `${monitor.responseTimeMs} ms`}
            </strong>
          </article>
          <article className="panel">
            <span>HTTP status</span>
            <strong className="panel-value">{monitor.statusCode ?? "—"}</strong>
          </article>
        </section>
        {monitor.lastError && <p className="monitor-error status-error">{monitor.lastError}</p>}

        <section className="monitor-section">
          <div className="section-heading">
            <div>
              <h2>Edit monitor</h2>
              <p>Changes to the target reset its status until the next check.</p>
            </div>
          </div>
          <form action={updateMonitor} className="monitor-form">
            <input type="hidden" name="id" value={monitor.id} />
            <label className="field">
              Monitor name
              <input name="name" required maxLength={80} defaultValue={monitor.name} />
            </label>
            <label className="field">
              Website URL or server IP/hostname
              <input name="target" required maxLength={2048} defaultValue={monitor.target} />
            </label>
            <label className="field">
              TCP port (for IP/hostname checks)
              <input
                name="port"
                type="number"
                min={1}
                max={65535}
                defaultValue={monitor.port ?? 443}
              />
            </label>
            <label className="field">
              Telegram chat ID (optional)
              <input
                name="telegramChatId"
                inputMode="numeric"
                defaultValue={monitor.telegramChatId ?? ""}
              />
            </label>
            <label className="checkbox-field">
              <input name="notifyEmail" type="checkbox" defaultChecked={monitor.notifyEmail} />
              Email me when this monitor goes down or recovers
            </label>
            <button className="button" type="submit">Save changes</button>
          </form>
        </section>
      </div>
    </main>
  );
}
