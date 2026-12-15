import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceStatusChart } from "@/app/components/ServiceStatusChart";
import { CountLineChart } from "@/app/components/CountLineChart";
import { addPublicStatusComment, deletePublicStatusComment, submitPublicStatusVote } from "@/app/status/actions";

export default async function PublicStatusDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const [{ id }, { error, notice }, session, cookieStore] = await Promise.all([
    params,
    searchParams,
    getSession(),
    cookies(),
  ]);
  const monitor = await prisma.publicMonitor.findUnique({
    where: { id },
    include: {
      checks: { orderBy: { checkedAt: "desc" }, take: 24 },
      votes: { orderBy: { createdAt: "desc" } },
      voteEvents: { orderBy: { createdAt: "asc" }, take: 500 },
      comments: {
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true } } },
      },
    },
  });
  if (!monitor) notFound();

  const works = monitor.votes.filter((vote) => vote.works).length;
  const notWorks = monitor.votes.length - works;
  const totalVotes = monitor.votes.length;
  const worksPercent = totalVotes ? Math.round((works / totalVotes) * 100) : null;
  const sessionId = cookieStore.get("dmonitoring_status_session")?.value;
  const currentVote = sessionId
    ? monitor.votes.find((vote) => vote.sessionId === sessionId)
    : null;
  const iconUrl =
    monitor.iconUrl ??
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(monitor.target).hostname)}&sz=64`;
  const checks = [...monitor.checks].reverse();
  const uptime = checks.length
    ? Math.round((checks.filter((check) => check.status === "UP").length / checks.length) * 100)
    : null;
  const chartEndTime = monitor.checks[0]?.checkedAt ?? monitor.updatedAt;
  const complaintPoints = Array.from({ length: 24 }, (_, index) => {
    const date = new Date(chartEndTime.getTime() - (23 - index) * 60 * 60 * 1000);
    const bucketStart = new Date(date);
    bucketStart.setMinutes(0, 0, 0);
    const value = monitor.voteEvents.filter((event) =>
      !event.works &&
      event.createdAt.getTime() >= bucketStart.getTime() &&
      event.createdAt.getTime() < bucketStart.getTime() + 60 * 60 * 1000
    ).length;
    return {
      label: bucketStart.toLocaleTimeString([], { hour: "2-digit" }),
      value,
    };
  });

  return (
    <main className="app-shell status-detail-page">
      <nav className="app-nav">
        <Link className="brand" href="/">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <div className="app-nav-links">
          <Link href="/">Status</Link>
          {session ? <Link href="/dashboard">Dashboard</Link> : <Link href="/sign-in">Sign in</Link>}
        </div>
      </nav>

      <div className="app-content">
        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}

        <header className="status-detail-heading">
          <Link className="back-link" href="/">← All public services</Link>
          <div className="status-detail-title">
            <span className="public-service-icon status-detail-icon">
              <img src={iconUrl} alt="" width={32} height={32} />
            </span>
            <div>
              <h1>{monitor.name}</h1>
              <p>{monitor.target}</p>
            </div>
            <span className={`status-badge ${monitor.status.toLowerCase()}`}>
              {monitor.status === "UP" ? "Operational" : monitor.status === "DOWN" ? "Unavailable" : "Checking"}
            </span>
          </div>
        </header>

        <section className="status-detail-grid">
          <div className="status-detail-chart-card">
            <div className="section-heading">
              <div>
                <h2>Ping history</h2>
                <p>Latest 24 checks and measured response time.</p>
              </div>
              <strong className="uptime-summary">{uptime === null ? "No data" : `${uptime}% uptime`}</strong>
            </div>
            <div className="detail-uptime-chart">
              <ServiceStatusChart
                checks={checks.map((check) => ({ ...check, checkedAt: check.checkedAt.toISOString() }))}
                large
                label={`Ping history for ${monitor.name}`}
              />
            </div>
          </div>

          <div className="status-detail-chart-card complaints-chart-card">
            <div className="section-heading">
              <div>
                <h2>Availability complaints</h2>
                <p>Reports of “Not works” grouped by hour.</p>
              </div>
              <strong className="uptime-summary">{notWorks} current reports</strong>
            </div>
            <CountLineChart
              points={complaintPoints}
              label={`Not works reports for ${monitor.name}`}
            />
          </div>

          <aside className="status-feedback-card">
            <h2>Community status</h2>
            <p>Share whether this service works for you right now.</p>
            <div className="feedback-vote-summary">
              <div>
                <strong>{worksPercent === null ? "—" : `${worksPercent}%`}</strong>
                <span>works</span>
              </div>
              <div>
                <strong>{totalVotes}</strong>
                <span>votes</span>
              </div>
            </div>
            <div className="feedback-vote-bar" aria-label={`${works} works, ${notWorks} not works`}>
              <span className="feedback-vote-up" style={{ width: `${worksPercent ?? 50}%` }} />
              <span className="feedback-vote-down" style={{ width: `${totalVotes ? 100 - (worksPercent ?? 50) : 50}%` }} />
            </div>
            <div className="feedback-actions">
              <form action={submitPublicStatusVote}>
                <input type="hidden" name="id" value={monitor.id} />
                <input type="hidden" name="works" value="true" />
                <button className={`feedback-button feedback-works${currentVote?.works ? " active" : ""}`} type="submit">
                  <span>✓</span> Works
                  <strong>{works}</strong>
                </button>
              </form>
              <form action={submitPublicStatusVote}>
                <input type="hidden" name="id" value={monitor.id} />
                <input type="hidden" name="works" value="false" />
                <button className={`feedback-button feedback-down${currentVote?.works === false ? " active" : ""}`} type="submit">
                  <span>×</span> Not works
                  <strong>{notWorks}</strong>
                </button>
              </form>
            </div>
            <span className="session-vote-note">One vote per browser session.</span>
          </aside>
        </section>

        <section className="status-comments">
          <div className="section-heading">
            <div>
              <h2>Comments</h2>
              <p>Only registered users can leave a comment.</p>
            </div>
          </div>
          {session ? (
            <form action={addPublicStatusComment} className="comment-form">
              <input type="hidden" name="id" value={monitor.id} />
              <textarea name="body" required minLength={2} maxLength={1000} placeholder="Share an update or report an issue..." />
              <button className="button" type="submit">Add comment</button>
            </form>
          ) : (
            <div className="comment-login">
              <span>Sign in to join the discussion.</span>
              <Link className="table-action" href="/sign-in">Sign in</Link>
            </div>
          )}
          <div className="comment-list">
            {monitor.comments.length === 0 ? (
              <div className="empty-state">No comments yet.</div>
            ) : monitor.comments.map((comment) => (
              <article className="comment-card" key={comment.id}>
                <div>
                  <strong>{comment.user.name}</strong>
                  <div className="comment-card-meta">
                    <time>{comment.createdAt.toLocaleString()}</time>
                    {(session?.role === "ADMIN" || session?.id === comment.userId) && (
                      <form action={deletePublicStatusComment}>
                        <input type="hidden" name="id" value={comment.id} />
                        <input type="hidden" name="publicMonitorId" value={monitor.id} />
                        <button className="comment-delete-button" type="submit">Delete</button>
                      </form>
                    )}
                  </div>
                </div>
                <p>{comment.body}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
