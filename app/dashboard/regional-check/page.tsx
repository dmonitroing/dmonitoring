import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { runRegionalAvailabilityCheck } from "./actions";
import { getSession, getSessionFingerprint } from "@/lib/auth";
import { MAX_REGIONAL_PROBES } from "@/lib/regional-probe";
import { prisma } from "@/lib/prisma";
import { PLAN_DETAILS } from "@/lib/plans";

export default async function RegionalCheckPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [query, sessionFingerprint, user] = await Promise.all([
    searchParams,
    getSessionFingerprint(),
    prisma.user.findUniqueOrThrow({
      where: { id: session.id },
      select: { plan: true },
    }),
  ]);
  const [monitors, servers, run] = await Promise.all([
    prisma.monitor.findMany({
      where: { userId: session.id, type: "HTTP" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, target: true },
    }),
    prisma.regionalProbeServer.findMany({
      where: { active: true, healthStatus: "ONLINE" },
      orderBy: [{ region: "asc" }, { name: "asc" }],
      select: { id: true, name: true, region: true },
    }),
    sessionFingerprint
      ? prisma.regionalAvailabilityRun.findFirst({
          where: { userId: session.id, sessionFingerprint },
          include: {
            monitor: { select: { name: true, target: true } },
            results: { orderBy: [{ region: "asc" }, { serverName: "asc" }] },
          },
        })
      : null,
  ]);

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          <Link href="/">Home</Link>
          <a href="/dashboard">Dashboard</a>
          <a href="/dashboard/profile">Profile</a>
          {session.role === "ADMIN" && <a href="/admin">Admin</a>}
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <a className="back-link" href="/dashboard">← Dashboard</a>
            <h1>Regional availability check</h1>
            <p>Check one of your saved HTTP monitors from up to {MAX_REGIONAL_PROBES} regions.</p>
          </div>
        </header>

        {query.error && <p className="error-box dashboard-message">{query.error}</p>}
        {query.notice && <p className="success-box dashboard-message">{query.notice}</p>}

        {user.plan === "FREE" ? (
          <section className="panel regional-check-empty">
            <h2>Available on paid plans</h2>
            <p>Upgrade to Pro or Business to run a regional availability check once per signed-in session.</p>
            <a className="button" href="/pricing">View paid plans</a>
          </section>
        ) : run ? (
          <section className="monitor-section">
            <div className="section-heading">
              <div>
                <h2>Results for {run.monitor.name}</h2>
                <p>{run.monitor.target} · Checked {run.createdAt.toLocaleString()}</p>
              </div>
              <span className="badge">One check per sign-in session</span>
            </div>
            {run.status === "RUNNING" ? (
              <p className="field-help">The check was started but did not finish. This session’s attempt has been used.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Region</th>
                      <th>Probe server</th>
                      <th>Status</th>
                      <th>Response time</th>
                      <th>HTTP code</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {run.results.map((result) => (
                      <tr key={result.id}>
                        <td>{result.region}</td>
                        <td>{result.serverName}</td>
                        <td>
                          <span className={`status-badge monitor-status ${result.status.toLowerCase()}`}>
                            {result.status}
                          </span>
                        </td>
                        <td>{result.latencyMs === null ? "—" : `${result.latencyMs} ms`}</td>
                        <td>{result.statusCode ?? "—"}</td>
                        <td>{result.error ?? "HTTP response received"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="field-help regional-check-used-note">
              The regional check is limited to once per signed-in session. Sign out and sign in again to start a new session.
            </p>
          </section>
        ) : (
          <section className="monitor-section">
            <div className="section-heading">
              <div>
                <h2>Choose a monitor and regions</h2>
                <p>{PLAN_DETAILS[user.plan].label} plan · one check in this signed-in session.</p>
              </div>
            </div>
            {monitors.length === 0 ? (
              <p className="field-help">Add an HTTP monitor to your dashboard before running a regional check.</p>
            ) : servers.length === 0 ? (
              <p className="field-help">No regional probe servers are currently available.</p>
            ) : (
              <form action={runRegionalAvailabilityCheck} className="regional-check-form">
                <label className="field">
                  HTTP monitor
                  <select name="monitorId" required defaultValue="">
                    <option value="" disabled>Choose one of your monitors</option>
                    {monitors.map((monitor) => (
                      <option key={monitor.id} value={monitor.id}>
                        {monitor.name} — {monitor.target}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset className="regional-check-servers">
                  <legend>Probe servers (choose up to {MAX_REGIONAL_PROBES})</legend>
                  {servers.map((server) => (
                    <label className="checkbox-field" key={server.id}>
                      <input name="serverIds" type="checkbox" value={server.id} />
                      {server.region} — {server.name}
                    </label>
                  ))}
                </fieldset>
                <p className="field-help">
                  The check sends one HTTP GET request per selected region to the saved monitor only and does not download the response body. No arbitrary URLs or commands are accepted.
                </p>
                <button className="button" type="submit">Run regional check</button>
              </form>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
