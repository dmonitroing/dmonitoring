import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deletePublicMonitor, savePublicMonitor } from "../actions";
import { AdminShell } from "../AdminShell";

export default async function PublicStatusAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [{ error, notice }, publicMonitors] = await Promise.all([
    searchParams,
    prisma.publicMonitor.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return (
    <AdminShell activeTab="public-status" error={error} notice={notice}>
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
    </AdminShell>
  );
}
