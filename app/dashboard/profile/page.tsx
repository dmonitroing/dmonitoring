import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signOut } from "@/app/actions";
import { updatePassword, updateProfile } from "./actions";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [{ error, notice }, user] = await Promise.all([
    searchParams,
    prisma.user.findUniqueOrThrow({
      where: { id: session.id },
      select: {
        name: true,
        email: true,
        notificationEmail: true,
        emailNotifications: true,
      },
    }),
  ]);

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
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content profile-content">
        <header className="page-heading">
          <div>
            <a className="back-link" href="/dashboard">← Dashboard</a>
            <h1>Profile settings</h1>
            <p>Manage your account and notification preferences.</p>
          </div>
        </header>

        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <div className="settings-grid">
          <section className="settings-card">
            <div className="settings-card-heading">
              <h2>Account details</h2>
              <p>Used for sign-in and account identification.</p>
            </div>
            <form action={updateProfile} className="settings-form">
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
                <span className="field-help">Leave blank to use your sign-in email.</span>
              </label>
              <label className="checkbox-field">
                <input
                  name="emailNotifications"
                  type="checkbox"
                  defaultChecked={user.emailNotifications}
                />
                Send email notifications for monitor events
              </label>
              <button className="button" type="submit">Save account</button>
            </form>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <h2>Password</h2>
              <p>Choose a strong password you do not use elsewhere.</p>
            </div>
            <form action={updatePassword} className="settings-form">
              <label className="field">
                Current password
                <input name="currentPassword" type="password" required autoComplete="current-password" />
              </label>
              <label className="field">
                New password
                <input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
              </label>
              <label className="field">
                Confirm new password
                <input name="confirmation" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
              </label>
              <button className="button" type="submit">Change password</button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
