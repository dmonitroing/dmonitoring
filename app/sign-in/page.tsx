import { signIn } from "@/app/actions";
import Link from "next/link";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="brand" href="/">
          <span className="brand-mark">D</span>
          <span>DMonitoring</span>
        </Link>
        <h1>Welcome back</h1>
        <p className="subtitle">Sign in to your DMonitoring account.</p>
        {error && <p className="error-box">{error}</p>}
        <form className="auth-form" action={signIn}>
          <label className="field">
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label className="field">
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          <button className="button" type="submit">Sign in</button>
        </form>
        <p className="auth-footer">New to DMonitoring? <a href="/sign-up">Create account</a></p>
      </section>
    </main>
  );
}
