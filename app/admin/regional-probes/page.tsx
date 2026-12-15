import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteRegionalProbeServer, saveRegionalProbeServer } from "../actions";
import { AdminShell } from "../AdminShell";

export default async function RegionalProbeAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [{ error, notice }, regionalProbeServers, sshKeys] = await Promise.all([
    searchParams,
    prisma.regionalProbeServer.findMany({
      orderBy: [{ region: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        region: true,
        host: true,
        port: true,
        sshKeyId: true,
        hostKeyFingerprint: true,
        active: true,
        healthStatus: true,
        lastHealthCheckedAt: true,
        lastHealthError: true,
      },
    }),
    prisma.adminSshKey.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, username: true },
    }),
  ]);

  return (
    <AdminShell activeTab="regional-probes" error={error} notice={notice}>
      <section className="regional-probe-admin monitor-section">
        <div className="section-heading">
          <div>
            <h2>Regional probe servers</h2>
            <p>Servers are tested before saving and polled every minute. Offline servers are hidden from paid users. Each server must have Python 3 and a pinned SHA256 host-key fingerprint.</p>
            <a className="panel-link" href="/dashboard/profile/ssh-keys">Manage administrator SSH keys</a>
          </div>
        </div>
        <form action={saveRegionalProbeServer} className="regional-probe-form">
          <label className="field">
            Server name
            <input name="name" required maxLength={80} placeholder="Frankfurt probe" />
          </label>
          <label className="field">
            Region
            <input name="region" required maxLength={80} placeholder="Europe · Frankfurt" />
          </label>
          <label className="field">
            SSH host
            <input name="host" required maxLength={253} placeholder="203.0.113.10" />
          </label>
          <label className="field">
            SSH port
            <input name="port" type="number" min={1} max={65535} defaultValue={22} required />
          </label>
          <label className="field">
            SSH key
            <select name="sshKeyId" required disabled={sshKeys.length === 0} defaultValue="">
              <option value="" disabled>Select a saved key</option>
              {sshKeys.map((key) => (
                <option key={key.id} value={key.id}>{key.name} ({key.username})</option>
              ))}
            </select>
          </label>
          <label className="field">
            Host-key fingerprint
            <input name="hostKeyFingerprint" required pattern="SHA256:[A-Za-z0-9+/]{43}" placeholder="SHA256:..." />
          </label>
          <label className="checkbox-field">
            <input name="active" type="checkbox" defaultChecked />
            Available to paid users
          </label>
          <button className="button" type="submit">Add probe server</button>
        </form>
        {regionalProbeServers.length > 0 && (
          <div className="regional-probe-list">
            {regionalProbeServers.map((server) => (
              <article className="regional-probe-card" key={server.id}>
                <p className="regional-probe-health">
                  Health: <strong>{server.healthStatus}</strong>
                  {" · "}Last checked: {server.lastHealthCheckedAt?.toLocaleString() ?? "Not checked yet"}
                </p>
                {server.lastHealthError && (
                  <p className="monitor-error status-error">{server.lastHealthError}</p>
                )}
                <form action={saveRegionalProbeServer} className="regional-probe-form">
                  <input type="hidden" name="id" value={server.id} />
                  <label className="field">
                    Server name
                    <input name="name" required maxLength={80} defaultValue={server.name} />
                  </label>
                  <label className="field">
                    Region
                    <input name="region" required maxLength={80} defaultValue={server.region} />
                  </label>
                  <label className="field">
                    SSH host
                    <input name="host" required maxLength={253} defaultValue={server.host} />
                  </label>
                  <label className="field">
                    SSH port
                    <input name="port" type="number" min={1} max={65535} required defaultValue={server.port} />
                  </label>
                  <label className="field">
                    SSH key
                    <select name="sshKeyId" required defaultValue={server.sshKeyId}>
                      {sshKeys.map((key) => (
                        <option key={key.id} value={key.id}>{key.name} ({key.username})</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Host-key fingerprint
                    <input name="hostKeyFingerprint" required pattern="SHA256:[A-Za-z0-9+/]{43}" defaultValue={server.hostKeyFingerprint} />
                  </label>
                  <label className="checkbox-field">
                    <input name="active" type="checkbox" defaultChecked={server.active} />
                    Available to paid users
                  </label>
                  <div className="regional-probe-actions">
                    <button className="table-action" type="submit">Save server</button>
                  </div>
                </form>
                <form action={deleteRegionalProbeServer}>
                  <input type="hidden" name="id" value={server.id} />
                  <button className="table-action" type="submit">Remove server</button>
                </form>
              </article>
            ))}
          </div>
        )}
      </section>
    </AdminShell>
  );
}
