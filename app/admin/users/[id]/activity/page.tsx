import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "@/app/admin/AdminShell";

export default async function AdminUserActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (session.role !== "ADMIN") redirect("/dashboard");

  const [{ id }, { page: pageParam }] = await Promise.all([params, searchParams]);
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true },
  });
  if (!user) notFound();

  const auditWhere = { OR: [{ userId: id }, { targetUserId: id }] };
  const auditLogCount = await prisma.auditLog.count({ where: auditWhere });
  const pageCount = Math.max(1, Math.ceil(auditLogCount / 50));
  const requestedPage = Number(pageParam);
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(pageCount, Math.max(1, requestedPage))
    : 1;
  const auditLogs = await prisma.auditLog.findMany({
    where: auditWhere,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * 50,
    take: 50,
    select: {
      id: true,
      action: true,
      actorEmail: true,
      actorRole: true,
      entityType: true,
      entityId: true,
      ipAddress: true,
      details: true,
      createdAt: true,
    },
  });

  return (
    <AdminShell activeTab="users">
      <header className="page-heading admin-user-heading">
        <div>
          <a className="back-link" href="/admin">← Users</a>
          <h2>Activity log</h2>
          <p>{user.name} · {user.email}</p>
        </div>
        <a className="button button-secondary" href={`/admin/users/${id}`}>Edit profile</a>
      </header>
      <section className="monitor-section">
        <div className="section-heading">
          <div>
            <h2>User activity</h2>
            <p>{auditLogCount} recorded events · page {page} of {pageCount}</p>
          </div>
          <div className="regional-probe-actions">
            {page > 1 && <a className="table-action" href={`/admin/users/${id}/activity?page=${page - 1}`}>Newer</a>}
            {page < pageCount && <a className="table-action" href={`/admin/users/${id}/activity?page=${page + 1}`}>Older</a>}
          </div>
        </div>
        {auditLogs.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Object</th>
                  <th>IP address</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td><time dateTime={entry.createdAt.toISOString()}>{entry.createdAt.toLocaleString()}</time></td>
                    <td>{entry.action.replaceAll("_", " ")}</td>
                    <td>{entry.actorEmail}{entry.actorRole ? ` (${entry.actorRole})` : ""}</td>
                    <td>{entry.entityType ?? "—"}{entry.entityId ? ` · ${entry.entityId}` : ""}</td>
                    <td><code>{entry.ipAddress ?? "Not available"}</code></td>
                    <td>{entry.details ? <code>{JSON.stringify(entry.details)}</code> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="field-help">No activity has been recorded yet.</p>
        )}
      </section>
    </AdminShell>
  );
}
