import { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Shield,
  LayoutDashboard,
  Globe2,
  ShieldAlert,
  ChartSpline,
  ScrollText,
  FolderLock,
  History,
  Database,
  RefreshCw,
  Users,
  Settings,
  PanelLeft,
  Search,
  Bell,
  ChevronDown,
  Plus,
  SlidersHorizontal,
  CalendarDays,
  LogOut,
} from "lucide-react";
import { Data, Row, api, states, colors, time } from "./data";
import { Drawer, Records } from "./Records";
import { Atlas } from "./Map";
import { Overview } from "./Charts";
import { Tools } from "./Tools";
import "@fontsource-variable/inter/index.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./style.css";
const nav: [string, typeof Shield][] = [
  ["Overview", LayoutDashboard],
  ["Global threat map", Globe2],
  ["Security incidents", ShieldAlert],
  ["Threat analytics", ChartSpline],
  ["Event logs", ScrollText],
  ["Evidence vault", FolderLock],
  ["Historical timeline", History],
  ["Database explorer", Database],
  ["Synchronization", RefreshCw],
  ["User management", Users],
  ["Settings", Settings],
];
function Brand() {
  return (
    <div className="brand">
      <Shield size={30} />
      <strong>
        Cyber<span>Track</span>
      </strong>
    </div>
  );
}
function Login({ done }: { done: () => void }) {
  const [signup, switchMode] = useState(false);
  const [username, name] = useState("");
  const [error, fail] = useState("");
  const [notice, notify] = useState("");
  const [busy, wait] = useState(false);
  function mode(create: boolean) {
    switchMode(create);
    fail("");
    notify("");
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const password = String(fields.get("password"));
    fail("");
    notify("");
    if (signup && password !== fields.get("confirm")) {
      fail("Passwords do not match. Please confirm your password again.");
      return;
    }
    wait(true);
    try {
      const data = await api(signup ? "signup" : "login", {
        username: username.trim(),
        password,
      });
      if (signup) {
        name(data.username);
        mode(false);
        notify("Account created. Sign in to view the dashboard.");
      } else {
        sessionStorage.token = data.token;
        done();
      }
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Unable to connect. Please try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="login">
      <article>
        <Brand />
        <div className="auth-switch" role="group" aria-label="Account access">
          <button
            disabled={busy}
            aria-pressed={!signup}
            onClick={() => mode(false)}
          >
            Sign in
          </button>
          <button
            disabled={busy}
            aria-pressed={signup}
            onClick={() => mode(true)}
          >
            Sign up
          </button>
        </div>
        <h2>{signup ? "Create your account" : "Sign in to your workspace"}</h2>
        <p>
          {signup
            ? "Get read-only access to the synthetic incident map, charts and reports."
            : "Geospatial threat intelligence · Synthetic lab"}
        </p>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <form key={signup ? "signup" : "login"} onSubmit={submit}>
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => name(e.target.value)}
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={signup ? 3 : 1}
              maxLength={40}
              pattern={signup ? "[a-zA-Z0-9_.\\-]+" : undefined}
              aria-describedby={signup ? "name-hint" : undefined}
            />
            {signup && (
              <small id="name-hint">
                3–40 letters, numbers, dots, underscores or hyphens.
              </small>
            )}
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={signup ? 12 : 1}
              maxLength={150}
              required
              aria-describedby={signup ? "password-hint" : undefined}
            />
            {signup && (
              <small id="password-hint">Use at least 12 characters.</small>
            )}
          </label>
          {signup && (
            <label>
              Confirm password
              <input
                type="password"
                name="confirm"
                autoComplete="new-password"
                required
                maxLength={150}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {busy
              ? signup
                ? "Creating account…"
                : "Signing in…"
              : signup
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
      </article>
    </div>
  );
}
const initial = {
  q: "",
  severity: "",
  country: "",
  status: "",
  category: "",
  region: "",
  center: "",
  km: "500",
  date: "All dates",
  start: "",
  end: "",
};
function App() {
  const [signed, sign] = useState(!!sessionStorage.token),
    [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [page, go] = useState(0),
    [mini, toggle] = useState(false),
    [menu, show] = useState(""),
    [filters, expand] = useState(false);
  const [f, filter] = useState(initial),
    [tick, reload] = useState(0),
    [drawer, open] = useState<Row | null | undefined>(undefined);
  useEffect(() => {
    document.body.dataset.motion = localStorage.motion || "on";
  }, []);
  useEffect(() => {
    if (!signed) return;
    let active = true;
    wait(true);
    fail("");
    api(
      "dashboard?" +
        new URLSearchParams({
          region: f.region,
          center: f.center || "0",
          km: String(
            Math.max(1, Math.min(20000, Math.round(Number(f.km) || 500))),
          ),
        }),
    )
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) {
          fail(String(e));
          set(undefined);
        }
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [signed, tick, f.region, f.center, f.km]);
  const rows = useMemo(() => {
    const cutoff =
      Date.now() -
      ({ "Last 24 hours": 1, "Last 7 days": 7, "Last 30 days": 30 }[f.date] ??
        Infinity) *
        86400000;
    return (
      data?.rows.filter(
        (r) =>
          (!f.q ||
            [
              r.title,
              r.ip,
              r.target,
              r.city,
              r.country,
              r.category,
              "CT-" + r.number,
            ]
              .join(" ")
              .toLowerCase()
              .includes(f.q.toLowerCase())) &&
          (["category", "severity", "country", "status"] as const).every(
            (k) => !f[k] || r[k] === f[k],
          ) &&
          Date.parse(r.occurred) >= cutoff &&
          (f.date !== "Custom" ||
            ((!f.start || Date.parse(r.occurred) >= Date.parse(f.start)) &&
              (!f.end || Date.parse(r.occurred) <= Date.parse(f.end)))),
      ) || []
    );
  }, [data, f]);
  if (!signed) return <Login done={() => sign(true)} />;
  function change(k: string, v: string) {
    filter({ ...f, [k]: v });
  }
  function navigate(i: number) {
    go(i);
    show("");
    if (innerWidth <= 850) toggle(false);
    window.scrollTo(0, 0);
  }
  if (!data)
    return (
      <div className="login">
        <article>
          <Brand />
          <p>{error || "Loading incident records…"}</p>
          {error && (
            <>
              <button onClick={() => reload(tick + 1)}>Retry</button>
              <button
                onClick={() => {
                  sessionStorage.clear();
                  location.reload();
                }}
              >
                Sign out
              </button>
            </>
          )}
        </article>
      </div>
    );
  const { user } = data;
  const choices = {
    severity: Object.keys(colors),
    category: data.categories,
    status: states,
    country: [...new Set(data.cities.map((c) => c.country))].sort(),
    region: data.regions,
  };
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);
  return (
    <div className={"shell " + (mini ? "mini" : "")}>
      <nav>
        <Brand />
        {nav.map(([label, Icon], i) =>
          (i === 9 && user.role !== "Administrator") ||
          (user.role === "Dashboard Viewer" && i > 3 && i !== 10) ? null : (
            <div key={label}>
              {[0, 4, 7].includes(i) && (
                <small>
                  {i === 0 ? "Workspace" : i === 4 ? "Investigation" : "System"}
                </small>
              )}
              <button
                title={label}
                aria-label={label}
                aria-current={page === i ? "page" : undefined}
                onClick={() => navigate(i)}
              >
                <Icon size={17} />
                <span>{label}</span>
              </button>
            </div>
          ),
        )}
        <section>
          <Database size={16} />{" "}
          <span>
            PostGIS {data.version}
            <small>
              {data.last
                ? "Last write " + time(data.last)
                : "No writes this session"}
            </small>
          </span>
        </section>
      </nav>
      <div className="workspace">
        <header>
          <button aria-label="Toggle navigation" onClick={() => toggle(!mini)}>
            <PanelLeft size={19} />
          </button>
          <div className="search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search incidents, IPs, locations…"
              aria-label="Search"
              value={f.q}
              onChange={(e) => {
                if (page > 3) go(2);
                change("q", e.target.value);
              }}
            />
          </div>
          <span className="health">
            <i />
            {busy ? "Updating" : "Database connected"}
          </span>
          <button
            aria-label="Refresh"
            onClick={() => {
              reload(tick + 1);
              show("");
            }}
          >
            <RefreshCw size={16} />
          </button>
          <button
            aria-label="Notifications"
            onClick={() => show(menu === "alerts" ? "" : "alerts")}
          >
            <Bell size={18} />
          </button>
          <button
            className="profile"
            onClick={() => show(menu === "user" ? "" : "user")}
          >
            <b>{user.username[0].toUpperCase()}</b>
            <span>
              {user.username}
              <small>{user.role}</small>
            </span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <article className="popover">
              {menu === "alerts" ? (
                <>
                  <h3>Recent critical incidents</h3>
                  {rows
                    .filter((r) => r.severity === "Critical")
                    .slice(0, 5)
                    .map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          show("");
                          open(r);
                        }}
                      >
                        {r.city} · CT-{r.number}
                      </button>
                    ))}
                  {!rows.some((r) => r.severity === "Critical") && (
                    <p>No matching alerts</p>
                  )}
                </>
              ) : (
                <button
                  onClick={() => {
                    sessionStorage.removeItem("token");
                    location.reload();
                  }}
                >
                  <LogOut size={16} />
                  Sign out
                </button>
              )}
            </article>
          )}
        </header>
        <main>
          <div className="heading">
            <div>
              <h1>{page ? nav[page][0] : "Threat overview"}</h1>
              <small>SYNTHETIC DATA &nbsp; / &nbsp; UTC</small>
            </div>
            {page < 4 && (
              <div className="controls">
                {dirty && (
                  <button onClick={() => filter(initial)}>Reset</button>
                )}
                <label className="range">
                  <CalendarDays size={15} />
                  <select
                    aria-label="Date range"
                    value={f.date}
                    onChange={(e) => {
                      change("date", e.target.value);
                      if (e.target.value === "Custom") expand(true);
                    }}
                  >
                    {[
                      "All dates",
                      "Last 24 hours",
                      "Last 7 days",
                      "Last 30 days",
                      "Custom",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <button aria-pressed={filters} onClick={() => expand(!filters)}>
                  <SlidersHorizontal size={15} />
                  Filters
                </button>
                {["Administrator", "Security Analyst"].includes(user.role) && (
                  <button className="primary" onClick={() => open(null)}>
                    <Plus size={16} />
                    New incident
                  </button>
                )}
              </div>
            )}
          </div>
          {page < 4 && filters && (
            <article className="controls">
              {Object.entries(choices).map(([k, values]) => (
                <select
                  key={k}
                  aria-label={k}
                  value={f[k as keyof typeof f]}
                  onChange={(e) => change(k, e.target.value)}
                >
                  <option value="">Any {k}</option>
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
              <select
                aria-label="Radius centre"
                value={f.center}
                onChange={(e) => change("center", e.target.value)}
              >
                <option value="">Radius centre</option>
                {data.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.city}
                  </option>
                ))}
              </select>
              {f.center && (
                <label>
                  Radius (km)
                  <input
                    type="number"
                    min="1"
                    max="20000"
                    value={f.km}
                    onChange={(e) => {
                      if (!e.target.value || e.target.validity.valid)
                        change("km", e.target.value);
                    }}
                  />
                </label>
              )}
              {f.date === "Custom" &&
                (["start", "end"] as const).map((k) => (
                  <label key={k}>
                    {k} (local)
                    <input
                      type="datetime-local"
                      value={f[k]}
                      onChange={(e) => change(k, e.target.value)}
                    />
                  </label>
                ))}
            </article>
          )}
          {[0, 3].includes(page) && (
            <Overview
              rows={rows}
              select={open}
              go={navigate}
              analytics={page === 3}
            />
          )}
          {page === 1 && (
            <article className="mapcard">
              <Atlas rows={rows} select={open} large />
            </article>
          )}
          {page < 4 ? (
            <Records rows={rows} select={open} brief={page !== 2} />
          ) : (
            <Tools
              key={page + "-" + tick}
              page={page}
              data={data}
              select={open}
            />
          )}
        </main>
      </div>
      {drawer !== undefined && (
        <Drawer
          row={drawer}
          data={data}
          close={() => open(undefined)}
          refresh={() => {
            reload(tick + 1);
            filter(initial);
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
