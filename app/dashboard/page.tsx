import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { signOut } from "@/app/actions";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          {session.role === "ADMIN" && <a href="/admin">Admin</a>}
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <h1>Good to see you, {session.name}</h1>
            <p>Your monitoring workspace is ready.</p>
          </div>
        </header>
        <section className="dashboard-grid">
          <article className="panel"><span>Monitors</span><strong>0</strong></article>
          <article className="panel"><span>Active incidents</span><strong>0</strong></article>
          <article className="panel"><span>Account role</span><strong>{session.role === "ADMIN" ? "Admin" : "User"}</strong></article>
        </section>
      </div>
    </main>
  );
}
