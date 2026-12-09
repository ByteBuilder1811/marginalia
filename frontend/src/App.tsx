import { Activity, ClipboardCheck, FilePlus2, FlaskConical, FolderSearch, ChevronsUpDown, Info, LayoutDashboard, LogOut, Users, Moon, Search, Settings as Cog, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Lockup, Mark, PageIcon, SidebarToggleIcon } from "./components/icons";
import Entrance from "./components/Entrance";
import { AuthProvider, useAuth } from "./lib/auth";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Team from "./pages/Team";
import { Empty, Modal } from "./components/ui";
import { api } from "./lib/api";
import type { App as Application } from "./lib/types";
import Board from "./pages/Board";
import Applications from "./pages/Applications";
import EvalLab from "./pages/EvalLab";
import Evidence from "./pages/Evidence";
import Intake from "./pages/Intake";
import Overview from "./pages/Overview";
import Report from "./pages/Report";
import Review from "./pages/Review";
import Settings from "./pages/Settings";
import Workspace from "./pages/Workspace";

type NavItem = readonly [string, string, React.ComponentType<{ size?: number }>];
const GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Work", items: [["/", "Overview", LayoutDashboard], ["/applications", "Investigations", FolderSearch], ["/intake", "New application", FilePlus2]] },
  { label: "Judgement", items: [["/review", "Review queue", ClipboardCheck], ["/eval", "Evaluation lab", FlaskConical]] },
  { label: "System", items: [["/team", "Team", Users], ["/settings", "Settings & status", Cog]] },
]
const NAV: NavItem[] = GROUPS.flatMap((g) => g.items);

function Palette({ onClose, toggleTheme }: { onClose: () => void; toggleTheme: () => void }) {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const [apps, setApps] = useState<Application[]>([]);
  useEffect(() => { api<Application[]>("/applications").then(setApps, () => {}); }, []);
  const items = useMemo(() => {
    const all = [
      ...NAV.filter(([to]) => to !== "/team" || can("team")).map(([to, label]) => ({ label, hint: "Go to", run: () => navigate(to) })),
      { label: "Toggle light or dark theme", hint: "Action", run: toggleTheme },
      ...apps.filter((a) => !a.is_history).flatMap((a) => [
        { label: `${a.company_name} (${a.id})`, hint: "Investigation", run: () => navigate(`/applications/${a.id}`) },
        { label: `${a.company_name}: report`, hint: "Report", run: () => navigate(`/applications/${a.id}/report`) },
      ]),
    ];
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((i) => terms.every((t) => i.label.toLowerCase().includes(t))).slice(0, 9);
  }, [apps, q, navigate, toggleTheme, can]);
  const choose = (i: number) => { const item = items[i]; if (item) { onClose(); item.run(); } };
  return (
    <Modal title="Command menu" onClose={onClose}>
      <div className="palette">
        <input data-autofocus role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={`cmd-${index}`}
          aria-label="Search pages and investigations" placeholder="Search pages and investigations…" value={q}
          onChange={(e) => { setQ(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") { e.preventDefault(); choose(index); }
          }} />
        <div id="cmd-list" role="listbox">
          {items.map((item, i) => (
            <div key={item.label} id={`cmd-${i}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onClick={() => choose(i)}>
              <span>{item.label}</span><span className="meta">{item.hint}</span>
            </div>
          ))}
          {!items.length && <Empty title="No matches">Try a company name or a page.</Empty>}
        </div>
      </div>
    </Modal>
  );
}

function Shell() {
  const { user, can, signOut, me } = useAuth();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const { pathname } = useLocation();
  const [demo, setDemo] = useState(false);
  useEffect(() => { api<{ public_demo: boolean }>("/system/status").then((s) => setDemo(s.public_demo), () => {}); }, []);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("ct-side") === "closed");
  useEffect(() => { localStorage.setItem("ct-side", collapsed ? "closed" : "open"); }, [collapsed]);
  const [queue, setQueue] = useState(0);
  useEffect(() => {
    api<unknown[]>("/review/queue").then((q) => setQueue(q.length), () => {});
  }, [pathname]);
  const toggleTheme = useMemo(() => () => setDark((d) => !d), []);
  useEffect(() => {
    if (dark) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    localStorage.setItem("ct-look", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === "b") { e.preventDefault(); setCollapsed((c) => !c); }
      else if (mod && k === "k") { e.preventDefault(); setPalette((p) => (p ? false : !document.querySelector("[role=dialog]"))); }
      else if (e.key === "[" && !mod && !e.altKey) {
        const t = e.target as HTMLElement;
        if (!/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) setCollapsed((c) => !c);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const out = (e: Event) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [menu]);
  useEffect(() => setMenu(false), [pathname]);
  // Panels pick up a soft light under the pointer.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>(".panel");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <div className={`shell${collapsed ? " collapsed" : ""}`}>
      <a className="skip" href="#main">Skip to content</a>
      <nav className="side" aria-label="Primary">
        <div className="side-head">
          <Link className="brand" to="/" aria-label="Marginalia, overview"><i className="brand-icon"><Mark size={30} /></i><span className="brand-full"><Lockup width={142} /></span></Link>
          <button className="side-toggle" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed} aria-controls="side-body"
            data-tip={collapsed ? "Open sidebar  [" : "Close sidebar  ["} aria-label={collapsed ? "Open sidebar" : "Close sidebar"}>
            <SidebarToggleIcon open={!collapsed} />
          </button>
        </div>
        <div className="side-body" id="side-body">
          <button className="nav side-search" onClick={() => setPalette(true)} data-tip="Search  ⌘K" aria-label="Search"><Search size={16} /><span>Search</span><kbd>⌘K</kbd></button>
          {GROUPS.map((g) => (
            <div className="nav-group" key={g.label} role="group" aria-label={g.label}>
              <div className="nav-label" aria-hidden="true">{g.label}</div>
              {g.items.filter(([to]) => to !== "/team" || can("team")).map(([to, label, Icon]) => (
                <NavLink key={to} to={to} end={to === "/"} className="nav" data-tip={label} aria-label={label}><Icon size={16} /><span>{label}</span>
                  {to === "/review" && queue > 0 && <b className="nav-count" aria-label={`${queue} waiting`}>{queue}</b>}
                </NavLink>
              ))}
            </div>
          ))}
        </div>
        <div className="side-foot">
          {user && (
            <div className="account" ref={menuRef}>
              {menu && (
                <div className="account-menu" role="menu" aria-label="Account">
                  <header><strong>{user.name}</strong><span>{user.email}</span><span>{me?.roles[user.role].label}{me?.demo ? " · demo persona" : ""}</span></header>
                  <Link role="menuitem" to="/welcome">About Marginalia</Link>
                  <button role="menuitem" onClick={() => { setMenu(false); signOut(); }}><LogOut size={16} />{me?.demo ? "Switch persona" : "Sign out"}</button>
                </div>
              )}
              <button className="account-btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} data-tip={`${user.name}, ${me?.roles[user.role].label}`}>
                <i aria-hidden="true">{user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</i>
                <span>{user.name}<small>{me?.roles[user.role].label}</small></span>
                <ChevronsUpDown size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          <div className="synthetic"><strong>Synthetic demo data.</strong> Every company and person is fictional.{demo && " Public demo: uploads and settings are locked, and review notes are visible to other visitors."}</div>
          <span className="synthetic-chip nav" tabIndex={0} role="note" data-tip="Synthetic demo data. Every company and person is fictional." aria-label="Synthetic demo data. Every company and person is fictional."><Info size={16} /></span>
          <button className="nav" onClick={toggleTheme} data-tip={dark ? "Light theme" : "Dark theme"} aria-label="Toggle theme">{dark ? <Sun size={16} /> : <Moon size={16} />}<span>{dark ? "Light theme" : "Dark theme"}</span></button>
        </div>
      </nav>
      <main id="main" key={pathname}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/applications" element={<Applications />} />
          <Route path="/intake" element={<Intake />} />
          <Route path="/applications/:id" element={<Workspace />} />
          <Route path="/applications/:id/board" element={<Board />} />
          <Route path="/applications/:id/evidence" element={<Evidence />} />
          <Route path="/applications/:id/report" element={<Report />} />
          <Route path="/review" element={<Review />} />
          <Route path="/eval" element={<EvalLab />} />
          <Route path="/team" element={<Team />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" action={<Link className="btn" to="/">Back to overview</Link>} />} />
        </Routes>
      </main>
      {pathname === "/" && !me?.auth_required && <Entrance />}
      {palette && <Palette onClose={() => setPalette(false)} toggleTheme={toggleTheme} />}
    </div>
  );
}

function Gate() {
  const { ready, me, signedIn } = useAuth();
  const { pathname, search, state } = useLocation();
  if (!ready) return <div className="boot" role="status" aria-label="Loading"><PageIcon width={96} /></div>;
  if (!me) return <Empty title="Cannot reach the server">Check that the Marginalia API is running, then reload.</Empty>;
  const back = (state as { from?: string } | null)?.from ?? "/";
  return (
    <Routes>
      <Route path="/welcome" element={<Landing />} />
      <Route path="/login" element={signedIn ? <Navigate to={back} replace /> : <Login />} />
      <Route path="*" element={signedIn ? <Shell /> : pathname === "/" ? <Landing /> : <Navigate to="/login" replace state={{ from: pathname + search }} />} />
    </Routes>
  );
}

export default function App() {
  return <AuthProvider><Gate /></AuthProvider>;
}
