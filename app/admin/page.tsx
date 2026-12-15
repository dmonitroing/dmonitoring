import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/app/actions";
import { PLAN_DETAILS } from "@/lib/plans";
import { deletePublicMonitor, savePublicMonitor, setUserPlan, setUserRole, toggleUserBlocked } from "./actions";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [users, monitorStatuses, publicMonitors] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { monitors: true } } },
    }),
    prisma.monitor.groupBy({
      by: ["userId", "status"],
      _count: { _all: true },
    }),
    prisma.publicMonitor.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  const statusesByUser = new Map<string, { up: number; down: number; unknown: number }>();
  for (const row of monitorStatuses) {
    let counts = statusesByUser.get(row.userId);
    if (!counts) {
      counts = { up: 0, down: 0, unknown: 0 };
      statusesByUser.set(row.userId, counts);
    }
    if (row.status === "UP") counts.up = row._count._all;
    if (row.status === "DOWN") counts.down = row._count._all;
    if (row.status === "UNKNOWN") counts.unknown = row._count._all;
  }

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          <a href="/dashboard">Dashboard</a>
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <h1>Administration</h1>
            <p>Manage accounts, subscription plans, and monitor health.</p>
          </div>
        </header>
        <section className="public-monitor-admin monitor-section">
          <div className="section-heading">
            <div>
              <h2>Public status monitors</h2>
              <p>These services appear on the public homepage.</p>
            </div>
          </div>
          <form action={savePublicMonitor} className="public-monitor-form">
            <label className="field">
              Service name
              <input name="name" required maxLength={80} placeholder="Google" />
            </label>
            <label className="field">
              URL
              <input name="target" type="url" required maxLength={2048} placeholder="https://google.com" />
            </label>
            <label className="field">
              Icon URL (optional)
              <input name="iconUrl" type="url" maxLength={2048} placeholder="Auto-detect favicon" />
            </label>
            <label className="field">
              Display order
              <input name="sortOrder" type="number" min={0} max={999} defaultValue={50} />
            </label>
            <label className="field">
              Ping interval (seconds)
              <input name="checkIntervalSeconds" type="number" min={10} max={3600} defaultValue={60} />
            </label>
            <label className="checkbox-field">
              <input name="active" type="checkbox" defaultChecked />
              Visible on homepage
            </label>
            <button className="button" type="submit">Add service</button>
          </form>
          {publicMonitors.length > 0 && (
            <div className="public-monitor-admin-list">
              {publicMonitors.map((publicMonitor) => (
                <article className="public-monitor-admin-card" key={publicMonitor.id}>
                  <form action={savePublicMonitor} className="public-monitor-edit-form">
                    <input type="hidden" name="id" value={publicMonitor.id} />
                    <input name="name" required maxLength={80} defaultValue={publicMonitor.name} aria-label="Service name" />
                    <input name="target" type="url" required maxLength={2048} defaultValue={publicMonitor.target} aria-label="Service URL" />
                    <input name="iconUrl" type="url" maxLength={2048} defaultValue={publicMonitor.iconUrl ?? ""} aria-label="Icon URL" />
                    <input name="sortOrder" type="number" min={0} max={999} defaultValue={publicMonitor.sortOrder} aria-label="Display order" />
                    <input name="checkIntervalSeconds" type="number" min={10} max={3600} defaultValue={publicMonitor.checkIntervalSeconds} aria-label="Ping interval in seconds" />
                    <label className="checkbox-field">
                      <input name="active" type="checkbox" defaultChecked={publicMonitor.active} />
                      Visible
                    </label>
                    <button className="table-action" type="submit">Save</button>
                  </form>
                  <form action={deletePublicMonitor}>
                    <input type="hidden" name="id" value={publicMonitor.id} />
                    <button className="table-action" type="submit">Remove</button>
                  </form>
                </article>
              ))}
            </div>
          )}
        </section>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Plan</th>
                <th>Monitors</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td><span className={`badge ${user.role === "ADMIN" ? "admin" : ""}`}>{user.role}</span></td>
                  <td>
                    <span className="badge">{PLAN_DETAILS[user.plan].label}</span>
                  </td>
                  <td>
                    <strong>{user._count.monitors} / {PLAN_DETAILS[user.plan].monitorLimit}</strong>
                    <span className="table-subtext">
                      {(statusesByUser.get(user.id)?.up ?? 0)} up ·{" "}
                      {(statusesByUser.get(user.id)?.down ?? 0)} down ·{" "}
                      {(statusesByUser.get(user.id)?.unknown ?? 0)} unknown
                    </span>
                  </td>
                  <td>{user.blocked ? "Blocked" : "Active"}</td>
                  <td>
                            <a className="table-action" href={`/admin/users/${user.id}`}>Edit user</a>
                            {" "}
                    <form action={setUserPlan} className="plan-form">
                      <input type="hidden" name="id" value={user.id} />
                      <select name="plan" defaultValue={user.plan} aria-label={`Plan for ${user.email}`}>
                        {Object.entries(PLAN_DETAILS).map(([plan, details]) => (
                          <option key={plan} value={plan}>{details.label}</option>
                        ))}
                      </select>
                      <button className="table-action" type="submit">Set plan</button>
                    </form>
                    <form action={setUserRole} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={user.id} />
                      <input type="hidden" name="role" value={user.role === "ADMIN" ? "USER" : "ADMIN"} />
                      <button className="table-action" type="submit">
                        Make {user.role === "ADMIN" ? "user" : "admin"}
                      </button>
                    </form>
                    {" "}
                    <form action={toggleUserBlocked} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={user.id} />
                      <button className="table-action" type="submit">
                        {user.blocked ? "Unblock" : "Block"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
