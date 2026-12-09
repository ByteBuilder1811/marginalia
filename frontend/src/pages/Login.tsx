import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { Lockup, PageIcon } from "../components/icons";
import { useAuth, type Person } from "../lib/auth";
import "./landing.css";

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export default function Login() {
  const { me, signInAs, signIn } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const demo = !!me?.demo;

  async function persona(p: Person) {
    setBusy(p.id); setError("");
    try { await signInAs(p.id); } catch (e) { setError((e as Error).message); setBusy(null); }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy("form"); setError("");
    try { await signIn(email, password); } catch (err) { setError((err as Error).message); setBusy(null); }
  }

  return (
    <div className="login">
      <a className="skip" href="#login-main">Skip to content</a>
      <main id="login-main" className="login-form">
        <Link to="/welcome" className="brand" aria-label="Marginalia, about"><Lockup width={220} /></Link>
        <h1>{demo ? "Choose who you’re signing in as" : "Sign in"}</h1>
        {demo ? (
          <>
            <p className="muted">This is a public demo, so there are no passwords. Each person below is fictional and has different permissions, enforced by the server.</p>
            <div className="personas" role="list">
              {me?.personas?.map((p) => {
                const role = me.roles[p.role];
                return (
                  <button key={p.id} role="listitem" className="persona" onClick={() => persona(p)} disabled={!!busy} aria-label={`Continue as ${p.name}, ${role.label}`}>
                    <i aria-hidden="true">{initials(p.name)}</i>
                    <span className="persona-text">
                      <strong>{p.name}</strong>
                      <span>{p.title}</span>
                      <small>{p.blurb}</small>
                    </span>
                    <span className="persona-role">{role.label}</span>
                    {busy === p.id ? <Loader2 className="spin" size={16} /> : <ArrowRight size={16} />}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <form onSubmit={submit} className="stack" noValidate>
            <p className="muted">Use the email and password set up for your team.</p>
            <label className="label">Email
              <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </label>
            <label className="label">Password
              <span className="pw">
                <input className="input" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="pw-toggle" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </span>
            </label>
            <button className="btn primary lg" disabled={!!busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
            <p className="meta">Five wrong attempts lock that email on this connection for ten minutes. Sessions end after twelve hours.</p>
          </form>
        )}
        {error && <p className="t-critical" role="alert">{error}</p>}
        <p className="meta login-foot">Synthetic demonstration data. <Link to="/welcome">What is Marginalia?</Link></p>
      </main>
      <aside className="login-art" aria-hidden="true">
        <div className="login-art-in">
          <PageIcon width={150} />
          <blockquote>Nothing here is called <em>verified</em> until a person has read the page and said so.</blockquote>
          <ul>
            <li><b /> Source fact</li><li><b className="c" /> Calculated</li><li><b className="m" /> Model interpretation, unverified</li><li><b className="o" /> Unresolved</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
