import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLAN_DETAILS } from "@/lib/plans";
import { setUserPlan, setUserRole, toggleUserBlocked } from "./actions";
import { AdminShell } from "./AdminShell";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [{ error, notice }, users, monitorStatuses] = await Promise.all([
    searchParams,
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
    <AdminShell activeTab="users" error={error} notice={notice}>
      <section className="monitor-section">
        <div className="section-heading">
          <div>
            <h2>Users</h2>
            <p>Manage accounts, plans, roles, and access.</p>
          </div>
        </div>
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
                  <td><span className="badge">{PLAN_DETAILS[user.plan].label}</span></td>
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
                    <div className="admin-table-actions">
                      <a className="table-action" href={`/admin/users/${user.id}`}>Edit profile</a>
                      <a className="table-action" href={`/admin/users/${user.id}/activity`}>Activity</a>
                      <form action={setUserPlan} className="plan-form">
                        <input type="hidden" name="id" value={user.id} />
                        <select name="plan" defaultValue={user.plan} aria-label={`Plan for ${user.email}`}>
                          {Object.entries(PLAN_DETAILS).map(([plan, details]) => (
                            <option key={plan} value={plan}>{details.label}</option>
                          ))}
                        </select>
                        <button className="table-action" type="submit">Set plan</button>
                      </form>
                      <form action={setUserRole}>
                        <input type="hidden" name="id" value={user.id} />
                        <input type="hidden" name="role" value={user.role === "ADMIN" ? "USER" : "ADMIN"} />
                        <button className="table-action" type="submit">
                          Make {user.role === "ADMIN" ? "user" : "admin"}
                        </button>
                      </form>
                      <form action={toggleUserBlocked}>
                        <input type="hidden" name="id" value={user.id} />
                        <button className="table-action" type="submit">
                          {user.blocked ? "Unblock" : "Block"}
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AdminShell>
  );
}
