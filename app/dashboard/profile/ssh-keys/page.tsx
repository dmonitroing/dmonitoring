import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteAdminSshKey, saveAdminSshKey } from "@/app/admin/actions";

export default async function SshKeysPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard/profile");

  const [{ error, notice }, sshKeys] = await Promise.all([
    searchParams,
    prisma.adminSshKey.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        username: true,
        createdAt: true,
        updatedAt: true,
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
          <Link href="/">Home</Link>
          <a href="/admin">Admin</a>
          <a href="/dashboard">Dashboard</a>
          <a href="/dashboard/profile">Profile</a>
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <a className="back-link" href="/dashboard/profile">← Profile settings</a>
            <h1>Administrator SSH keys</h1>
            <p>Save keys once, then choose one by name when configuring a regional probe server.</p>
          </div>
        </header>

        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <p className="field-help ssh-key-security-note">
          Private keys and passphrases are encrypted before they are stored. Set
          {" "}<code>REGIONAL_PROBE_ENCRYPTION_KEY</code> to a base64-encoded 32-byte key.
          Saved key material is never shown again; leave replacement fields blank to keep it unchanged.
        </p>

        <section className="monitor-section">
          <div className="section-heading">
            <div>
              <h2>Add an SSH key</h2>
              <p>Use a key authorized only for the registered probe servers.</p>
            </div>
          </div>
          <form action={saveAdminSshKey} className="regional-probe-form ssh-key-form">
            <label className="field">
              Key name
              <input name="name" required maxLength={80} placeholder="eu-probes" />
            </label>
            <label className="field">
              SSH username
              <input name="username" required maxLength={64} placeholder="dmonitoring" />
            </label>
            <label className="field regional-probe-secret">
              Private key
              <textarea name="privateKey" required maxLength={20000} rows={6} autoComplete="off" />
            </label>
            <label className="field">
              Passphrase (if required)
              <input name="passphrase" type="password" maxLength={512} autoComplete="new-password" />
            </label>
            <button className="button" type="submit">Save SSH key</button>
          </form>
        </section>

        <section className="monitor-section">
          <div className="section-heading">
            <div>
              <h2>Saved keys</h2>
              <p>{sshKeys.length} administrator key{sshKeys.length === 1 ? "" : "s"} available.</p>
            </div>
          </div>
          {sshKeys.length > 0 ? (
            <div className="regional-probe-list">
              {sshKeys.map((key) => (
                <article className="regional-probe-card" key={key.id}>
                  <form action={saveAdminSshKey} className="regional-probe-form ssh-key-form">
                    <input type="hidden" name="id" value={key.id} />
                    <label className="field">
                      Key name
                      <input name="name" required maxLength={80} defaultValue={key.name} />
                    </label>
                    <label className="field">
                      SSH username
                      <input name="username" required maxLength={64} defaultValue={key.username} />
                    </label>
                    <label className="field regional-probe-secret">
                      Replace private key
                      <textarea name="privateKey" maxLength={20000} rows={5} autoComplete="off" placeholder="Leave blank to keep the current key" />
                    </label>
                    <label className="field">
                      New passphrase
                      <input name="passphrase" type="password" maxLength={512} autoComplete="new-password" />
                    </label>
                    <div className="regional-probe-actions">
                      <span className="field-help">Updated {key.updatedAt.toLocaleString()}</span>
                      <button className="table-action" type="submit">Save changes</button>
                    </div>
                  </form>
                  <form action={deleteAdminSshKey}>
                    <input type="hidden" name="id" value={key.id} />
                    <button className="table-action" type="submit">Remove key</button>
                  </form>
                </article>
              ))}
            </div>
          ) : (
            <p className="field-help">No SSH keys saved yet.</p>
          )}
        </section>
      </div>
    </main>
  );
}
