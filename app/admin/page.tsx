import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/app/actions";
import { setUserRole, toggleUserBlocked } from "./actions";

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
  });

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
            <p>Manage accounts and access levels.</p>
          </div>
        </header>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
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
                  <td>{user.blocked ? "Blocked" : "Active"}</td>
                  <td>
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
