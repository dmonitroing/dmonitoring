import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/app/actions";
import { PLAN_DETAILS } from "@/lib/plans";
import { setUserPlan, setUserRole, toggleUserBlocked } from "./actions";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [users, monitorStatuses] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { monitors: true } } },
    }),
    prisma.monitor.groupBy({
      by: ["userId", "status"],
      _count: { _all: true },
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
