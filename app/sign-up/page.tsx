import { register } from "@/app/actions";
import Link from "next/link";

export default async function SignUpPage({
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
        <h1>Create account</h1>
        <p className="subtitle">Start monitoring your critical infrastructure.</p>
        {error && <p className="error-box">{error}</p>}
        <form className="auth-form" action={register}>
          <label className="field">
            Name
            <input name="name" type="text" autoComplete="name" required />
          </label>
          <label className="field">
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label className="field">
            Password
            <input name="password" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <button className="button" type="submit">Create account</button>
        </form>
        <p className="auth-footer">Already have an account? <a href="/sign-in">Sign in</a></p>
      </section>
    </main>
  );
}
