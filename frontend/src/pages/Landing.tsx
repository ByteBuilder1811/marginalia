import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { CalcIcon, Lockup, ModelIcon, OpenIcon, SourceIcon } from "../components/icons";
import { useAuth, type Role } from "../lib/auth";
import "./landing.css";

const STEPS = [
  ["01", "Read", "Every uploaded file is turned into text with its page and character offsets. Scanned images are flagged as unreadable instead of guessed at.", SourceIcon],
  ["02", "Check", "Eleven deterministic rules compare the sources: turnover against the tax return, credits against the bank, officers against the register.", CalcIcon],
  ["03", "Decide", "A person confirms or dismisses each finding, with a note. Only then does it count as reviewed, and the decision lands in an audit trail.", ShieldCheck],
] as const;

const KINDS = [
  ["Source fact", "Quoted from a document, with the page it came from.", SourceIcon],
  ["Calculated", "Computed from source figures; the formula is shown.", CalcIcon],
  ["Model interpretation", "Written by a language model. Always marked unverified.", ModelIcon],
  ["Unresolved", "The sources do not settle it. Said plainly.", OpenIcon],
] as const;

const ROLE_ORDER: Role[] = ["analyst", "reviewer", "admin"];

export default function Landing() {
  const { me, signedIn } = useAuth();
  const cta = signedIn ? { to: "/", label: "Open the workspace" } : { to: "/login", label: me?.demo ? "Enter the demo" : "Sign in" };
  return (
    <div className="lp">
      <a className="skip" href="#lp-main">Skip to content</a>
      <header className="lp-nav">
        <Link to="/welcome" className="brand" aria-label="Marginalia"><Lockup width={210} /></Link>
        <nav aria-label="Page sections">
          <a href="#how">How it works</a><a href="#honest">Honest by design</a><a href="#roles">Who does what</a>
        </nav>
        <Link className="btn primary" to={cta.to}>{cta.label} <ArrowRight size={15} /></Link>
      </header>

      <main id="lp-main">
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">Credit investigation for small businesses</p>
            <h1>Every claim,<br /><em>traced to the line</em><br />it came from.</h1>
            <p className="lp-lede">Marginalia reads a business’s application, accounts, tax return and bank statements, finds where they disagree, and shows the exact passages side by side. A person makes the call.</p>
            <div className="row">
              <Link className="btn primary lg" to={cta.to}>{cta.label} <ArrowRight size={16} /></Link>
              <a className="btn lg" href="#how">See how a conflict is found</a>
            </div>
            <p className="lp-fine">The demo uses fictional companies and no real documents.</p>
          </div>

          <figure className="lp-board" aria-label="Illustration: two documents report different turnover for the same company">
            <svg className="lp-threads" viewBox="0 0 560 420" preserveAspectRatio="none" aria-hidden="true">
              <path d="M150 150 C 250 150, 250 230, 330 250" /><path d="M170 330 C 250 330, 270 280, 330 262" />
            </svg>
            <div className="lp-paper a">
              <small>Application form · page 1</small>
              <i /><i className="s" /><p>Turnover <mark>£2,600,000</mark></p><i /><i className="s" />
            </div>
            <div className="lp-paper b">
              <small>Tax return · page 1</small>
              <i /><p>Turnover declared <mark>£1,872,500</mark></p><i className="s" /><i />
            </div>
            <div className="lp-finding">
              <span className="lp-chip">Critical · Revenue</span>
              <strong>Turnover conflicts by 28.0%</strong>
              <span className="muted">£727,500 between the application form and the tax return.</span>
              <span className="lp-unrev">Not yet reviewed</span>
            </div>
            <figcaption>Illustration from the synthetic demo case “Northgate Freight Ltd”.</figcaption>
          </figure>
        </section>

        <section className="lp-strip" aria-label="At a glance">
          {["Text and PDF sources", "11 deterministic rules", "Every finding cites a passage", "Nothing verified until a person decides"].map((t) => (
            <span key={t}><Check size={14} />{t}</span>
          ))}
        </section>

        <section id="how" className="lp-sec">
          <h2>From a folder of documents to a decision you can defend</h2>
          <div className="lp-steps">
            {STEPS.map(([n, title, text, Icon]) => (
              <article key={n} className="lp-card">
                <span className="lp-n">{n}</span><Icon size={22} /><h3>{title}</h3><p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="honest" className="lp-sec lp-split">
          <div>
            <h2>Four kinds of statement, never blurred together</h2>
            <p className="lp-lede">The usual failure of AI in credit is a confident sentence nobody can check. Here every statement wears its origin.</p>
            <ul className="lp-kinds">
              {KINDS.map(([name, text, Icon]) => (<li key={name}><Icon size={20} /><div><strong>{name}</strong><span>{text}</span></div></li>))}
            </ul>
          </div>
          <aside className="lp-card lp-limits">
            <h3>What we do not claim</h3>
            <ul>
              <li>All data in the demo is synthetic. Every company and person is fictional.</li>
              <li>Evaluation scores are measured on the same scenarios the rules were written against, so they are not a forecast of real-world accuracy.</li>
              <li>The public demo never calls a language model. Interpretations only appear in a private install with a key.</li>
              <li>This is not credit advice, and no finding is a fact until a reviewer records a decision.</li>
            </ul>
          </aside>
        </section>

        <section id="roles" className="lp-sec">
          <h2>Three roles, enforced by the server</h2>
          <div className="lp-steps">
            {ROLE_ORDER.map((r) => {
              const info = me?.roles?.[r];
              return (
                <article key={r} className="lp-card">
                  <h3>{info?.label ?? r}</h3>
                  <ul className="lp-can">{info?.can.map((c) => (<li key={c}><Check size={14} />{c}</li>))}</ul>
                  {!!info?.cannot.length && <ul className="lp-cannot">{info.cannot.map((c) => (<li key={c}>Not: {c}</li>))}</ul>}
                </article>
              );
            })}
          </div>
        </section>

        <section className="lp-final">
          <Lockup width={360} />
          <h2>See one conflict, end to end.</h2>
          <p>Pick a role, open a case, and follow a figure back to the page it was written on.</p>
          <Link className="btn primary lg" to={cta.to}>{cta.label} <ArrowRight size={16} /></Link>
        </section>
      </main>

      <footer className="lp-foot">
        <span>Synthetic demonstration data. Not credit advice.</span>
        <Lockup width={150} />
      </footer>
    </div>
  );
}
