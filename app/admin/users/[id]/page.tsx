import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/app/actions";
import { updateAdminUser } from "@/app/admin/actions";
import { PLAN_DETAILS } from "@/lib/plans";

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [{ id }, { error, notice }] = await Promise.all([
    params,
    searchParams,
  ]);
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) notFound();

  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          <a href="/admin">Administration</a>
          <a href="/dashboard">Dashboard</a>
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content profile-content">
        <header className="page-heading">
          <div>
            <a className="back-link" href="/admin">← Administration</a>
            <h1>Edit user</h1>
            <p>{user.email}</p>
          </div>
          <span className={`badge ${user.blocked ? "" : "admin"}`}>
            {user.blocked ? "Blocked" : "Active"}
          </span>
        </header>

        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <section className="settings-card admin-user-card">
          <div className="settings-card-heading">
            <h2>Account settings</h2>
            <p>Changes apply immediately after saving.</p>
          </div>
          <form action={updateAdminUser} className="settings-form admin-user-form">
            <input type="hidden" name="id" value={user.id} />
            <label className="field">
              Name
              <input name="name" required minLength={2} maxLength={80} defaultValue={user.name} />
            </label>
            <label className="field">
              Sign-in email
              <input name="email" type="email" required maxLength={254} defaultValue={user.email} />
            </label>
            <label className="field">
              Notification email
              <input
                name="notificationEmail"
                type="email"
                maxLength={254}
                defaultValue={user.notificationEmail ?? ""}
                placeholder={user.email}
              />
              <span className="field-help">Leave blank to use the sign-in email.</span>
            </label>
            <label className="checkbox-field">
              <input
                name="emailNotifications"
                type="checkbox"
                defaultChecked={user.emailNotifications}
              />
              Send email notifications
            </label>
            <label className="field">
              Role
              <select name="role" defaultValue={user.role}>
                <option value="USER">User</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </label>
            <label className="field">
              Subscription plan
              <select name="plan" defaultValue={user.plan}>
                {Object.entries(PLAN_DETAILS).map(([plan, details]) => (
                  <option key={plan} value={plan}>{details.label} — {details.monitorLimit} monitors</option>
                ))}
              </select>
            </label>
            <label className="checkbox-field">
              <input name="blocked" type="checkbox" defaultChecked={user.blocked} />
              Block account
            </label>
            <label className="field">
              Set new password
              <input name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" placeholder="Leave blank to keep current password" />
              <span className="field-help">Minimum 8 characters.</span>
            </label>
            <button className="button" type="submit">Save user</button>
          </form>
        </section>
      </div>
    </main>
  );
}
