"use client";

import { useEffect, useRef, useState } from "react";
import { ServiceStatusChart } from "./ServiceStatusChart";

type Check = {
  id: string;
  status: "UP" | "DOWN" | "UNKNOWN";
  responseTimeMs: number | null;
  checkedAt: string;
};

type PublicMonitor = {
  id: string;
  name: string;
  target: string;
  iconUrl: string | null;
  status: "UP" | "DOWN" | "UNKNOWN";
  responseTimeMs: number | null;
  checks: Check[];
};

export function PublicStatusPanel({ initialMonitors }: { initialMonitors: PublicMonitor[] }) {
  const [monitors, setMonitors] = useState(initialMonitors);
  const [hovered, setHovered] = useState<PublicMonitor | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const closeHoverTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch("/api/status/public", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as PublicMonitor[];
        if (!cancelled) {
          setMonitors(data);
          setLastUpdated(new Date());
          setHovered((current) => current ? data.find((monitor) => monitor.id === current.id) ?? null : null);
        }
      } catch {}
    };
    void refresh();
    const interval = window.setInterval(refresh, 10_000);
    const closeOnScroll = () => setHovered(null);
    window.addEventListener("scroll", closeOnScroll, { passive: true });
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("scroll", closeOnScroll);
      if (closeHoverTimer.current !== null) window.clearTimeout(closeHoverTimer.current);
    };
  }, []);

  return (
    <>
      <div className="public-status-heading">
        <div>
          <div className="eyebrow">Global service status</div>
          <h2>Platform availability</h2>
        </div>
        <span className="public-status-live">
          <span /> Live monitoring
          {lastUpdated && <time>Updated {lastUpdated.toLocaleTimeString()}</time>}
        </span>
      </div>
      {monitors.length === 0 ? (
        <div className="empty-state">No public services configured.</div>
      ) : (
        <div className="public-status-grid">
          {monitors.map((monitor) => {
            const checks = [...monitor.checks].reverse();
            const uptime = checks.length
              ? Math.round((checks.filter((check) => check.status === "UP").length / checks.length) * 100)
              : null;
            const iconUrl =
              monitor.iconUrl ??
              `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(monitor.target).hostname)}&sz=64`;
            return (
              <a
                className="public-status-card"
                key={monitor.id}
                href={`/status/${monitor.id}`}
                onMouseEnter={() => {
                  if (closeHoverTimer.current !== null) window.clearTimeout(closeHoverTimer.current);
                  setHovered(monitor);
                }}
                onMouseLeave={() => {
                  closeHoverTimer.current = window.setTimeout(() => setHovered(null), 120);
                }}
                onFocus={() => setHovered(monitor)}
                tabIndex={0}
              >
                <div className="public-service-row">
                  <div className="public-service-name">
                    <span className="public-service-icon">
                      <img src={iconUrl} alt="" width={28} height={28} />
                    </span>
                    <div>
                      <h3>{monitor.name}</h3>
                      <p>{monitor.target}</p>
                    </div>
                  </div>
                  <span className={`status-badge ${monitor.status.toLowerCase()}`}>
                    {monitor.status === "UP" ? "Operational" : monitor.status === "DOWN" ? "Unavailable" : "Checking"}
                  </span>
                </div>
                <div className="uptime-chart" aria-label={`${uptime ?? 0}% availability for ${monitor.name}`}>
                  <ServiceStatusChart
                    checks={checks}
                    label={`${uptime ?? 0}% uptime for ${monitor.name}`}
                  />
                </div>
                <div className="public-status-meta">
                  <strong>{uptime === null ? "No data" : `${uptime}% uptime`}</strong>
                  <span>{monitor.responseTimeMs === null ? "Waiting for check" : `${monitor.responseTimeMs} ms`}</span>
                </div>
              </a>
            );
          })}
        </div>
      )}

      {hovered && (
        <div
          className="service-detail-modal"
          role="dialog"
          aria-label={`${hovered.name} availability details`}
          onMouseEnter={() => {
            if (closeHoverTimer.current !== null) window.clearTimeout(closeHoverTimer.current);
          }}
          onMouseLeave={() => setHovered(null)}
        >
          <div className="service-detail-modal-head">
            <div className="public-service-name">
              <span className="public-service-icon">
                <img
                  src={hovered.iconUrl ?? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(hovered.target).hostname)}&sz=64`}
                  alt=""
                  width={28}
                  height={28}
                />
              </span>
              <div>
                <h3>{hovered.name}</h3>
                <p>{hovered.target}</p>
              </div>
            </div>
            <span className={`status-badge ${hovered.status.toLowerCase()}`}>
              {hovered.status === "UP" ? "Operational" : hovered.status === "DOWN" ? "Unavailable" : "Checking"}
            </span>
          </div>
          <div className="service-detail-ping">
            <strong>{hovered.responseTimeMs === null ? "—" : `${hovered.responseTimeMs} ms`}</strong>
            <span>Latest ping</span>
          </div>
          <ServiceStatusChart
            checks={[...hovered.checks].reverse()}
            large
            label={`Ping history for ${hovered.name}`}
          />
          <div className="service-detail-footer">
            <span>{hovered.checks.length} recent checks</span>
            <span>Auto-refresh 10 sec</span>
          </div>
        </div>
      )}
    </>
  );
}
