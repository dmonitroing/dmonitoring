import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateAdminUser } from "@/app/admin/actions";
import { AdminShell } from "@/app/admin/AdminShell";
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

  const [{ id }, { error, notice }] = await Promise.all([params, searchParams]);
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      notificationEmail: true,
      emailNotifications: true,
      role: true,
      plan: true,
      blocked: true,
    },
  });
  if (!user) notFound();

  return (
    <AdminShell activeTab="users" error={error} notice={notice}>
      <header className="page-heading admin-user-heading">
        <div>
          <a className="back-link" href="/admin">← Users</a>
          <h2>Edit user</h2>
          <p>{user.email}</p>
        </div>
        <div className="admin-user-heading-actions">
          <a className="button button-secondary" href={`/admin/users/${id}/activity`}>Activity log</a>
          <span className={`badge ${user.blocked ? "" : "admin"}`}>
            {user.blocked ? "Blocked" : "Active"}
          </span>
        </div>
      </header>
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
    </AdminShell>
  );
}
