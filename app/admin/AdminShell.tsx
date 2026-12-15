import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import styles from "./AdminShell.module.css";

type AdminTab = "users" | "regional-probes" | "public-status";

const tabs: { id: AdminTab; label: string; href: string }[] = [
  { id: "users", label: "Users", href: "/admin" },
  { id: "regional-probes", label: "Regional servers", href: "/admin/regional-probes" },
  { id: "public-status", label: "Public status", href: "/admin/public-status" },
];

export function AdminShell({
  activeTab,
  error,
  notice,
  children,
}: {
  activeTab: AdminTab;
  error?: string;
  notice?: string;
  children: ReactNode;
}) {
  return (
    <main className="app-shell">
      <nav className="app-nav">
        <a className="brand" href="/dashboard">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </a>
        <div className="app-nav-links">
          <Link href="/">Home</Link>
          <a href="/dashboard">Dashboard</a>
          <form action={signOut}><button className="logout-button" type="submit">Sign out</button></form>
        </div>
      </nav>
      <div className="app-content">
        <header className="page-heading">
          <div>
            <h1>Administration</h1>
            <p>Manage users and monitoring services.</p>
          </div>
        </header>
        <nav className={styles.tabs} aria-label="Administration sections">
          {tabs.map((tab) => (
            <Fragment key={tab.id}>
              <a
                className={activeTab === tab.id ? `${styles.tab} ${styles.active}` : styles.tab}
                href={tab.href}
                aria-current={activeTab === tab.id ? "page" : undefined}
              >
                {tab.label}
              </a>{" "}
            </Fragment>
          ))}
        </nav>
        {error && <p className="error-box dashboard-message">{error}</p>}
        {notice && <p className="success-box dashboard-message">{notice}</p>}
        {children}
      </div>
    </main>
  );
}
