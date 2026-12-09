import { Check } from "lucide-react";
import { Empty, Load, useToast } from "../components/ui";
import { send, useApi } from "../lib/api";
import { useAuth, type Person, type Role, type RoleInfo } from "../lib/auth";
import { dateTime } from "../lib/format";

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export default function Team() {
  const { can, user, me } = useAuth();
  const toast = useToast();
  const q = useApi<{ users: Person[]; roles: Record<Role, RoleInfo> }>(can("team") ? "/users" : null);
  const locked = !!me?.demo;
  if (!can("team")) return <Empty title="Administrators only">Ask an administrator if you need to see or change who has access.</Empty>;
  const patch = (u: Person, body: { role?: Role; active?: boolean }) =>
    send(`/users/${u.id}`, body, "PATCH").then(() => { toast(`Updated ${u.name}.`); q.reload(); }, (e: Error) => toast(e.message));
  return (
    <>
      <div className="page-head"><div><h1>Team</h1><p>Who can sign in, and what each role is allowed to change.</p></div></div>
      <Load q={q}>{(d) => (
        <>
          <section className="panel">
            <header><h2>People</h2><span className="meta">{locked ? "Locked in the public demo" : `${d.users.length} accounts`}</span></header>
            <table className="stack-sm">
              <thead><tr><th>Person</th><th>Role</th><th>Access</th><th>Last signed in</th></tr></thead>
              <tbody>{d.users.map((u) => {
                const self = u.id === user?.id;
                return (
                  <tr key={u.id}>
                    <td data-l="Person"><span className="who-cell"><i aria-hidden="true">{initials(u.name)}</i><span><strong>{u.name}</strong>{self && <em className="you"> you</em>}<br /><span className="meta">{u.title} · {u.email}</span></span></span></td>
                    <td data-l="Role">
                      <select className="input sm" aria-label={`Role for ${u.name}`} value={u.role} disabled={locked || self} title={self ? "You cannot change your own role." : undefined}
                        onChange={(e) => patch(u, { role: e.target.value as Role })}>
                        {(Object.keys(d.roles) as Role[]).map((r) => <option key={r} value={r}>{d.roles[r].label}</option>)}
                      </select>
                    </td>
                    <td data-l="Access">
                      <label className="row"><input type="checkbox" checked={!!u.active} disabled={locked || self} onChange={(e) => patch(u, { active: e.target.checked })} />{u.active ? "Can sign in" : "Disabled"}</label>
                    </td>
                    <td data-l="Last signed in" className="meta">{u.last_login_at ? dateTime(u.last_login_at) : "Never"}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </section>
          <h2 style={{ margin: "28px 0 12px" }}>What each role can do</h2>
          <div className="role-grid">
            {(Object.keys(d.roles) as Role[]).map((r) => (
              <section key={r} className="panel pad stack">
                <h3>{d.roles[r].label}</h3>
                <ul className="lp-can">{d.roles[r].can.map((c) => <li key={c}><Check size={14} />{c}</li>)}</ul>
                {!!d.roles[r].cannot.length && <ul className="lp-cannot">{d.roles[r].cannot.map((c) => <li key={c}>Not: {c}</li>)}</ul>}
              </section>
            ))}
          </div>
          <p className="meta" style={{ marginTop: 16 }}>Roles are enforced by the API, not just hidden in the interface. Every sign-in, sign-out and role change is added to the audit trail.</p>
        </>
      )}</Load>
    </>
  );
}
