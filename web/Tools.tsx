import { useEffect, useState } from "react";
import { Grid, FileList } from "./Records";
import { Atlas } from "./Map";
import { api, Data, Row } from "./data";

export function Tools({
  page,
  data,
  select,
}: {
  page: number;
  data: Data;
  select: (r: Row) => void;
}) {
  const [result, set] = useState<any>(),
    [error, fail] = useState(""),
    [name, choose] = useState(page === 6 ? "As of" : "Tables");
  const [valid, v] = useState(""),
    [known, k] = useState("");
  const explorer = [6, 7].includes(page);
  async function load() {
    fail("");
    set(null);
    try {
      const params = new URLSearchParams({ name });
      if (valid) params.set("valid", new Date(valid).toISOString());
      if (known) params.set("known", new Date(known).toISOString());
      set(
        await api(
          explorer
            ? name === "Benchmark"
              ? "benchmark"
              : "explore?" + params
            : page === 5
              ? "files"
              : page === 9
                ? "users"
                : "activity",
        ),
      );
    } catch (e) {
      fail(String(e));
    }
  }
  useEffect(() => {
    if (page !== 10) load();
  }, []);
  if (page === 10)
    return (
      <article>
        <h3>Display preferences</h3>
        <label>
          <input
            type="checkbox"
            defaultChecked={localStorage.motion === "off"}
            onChange={(e) => {
              localStorage.motion = e.target.checked ? "off" : "on";
              document.body.dataset.motion = localStorage.motion;
            }}
          />{" "}
          Reduce route motion
        </label>
        <p>
          UTC timestamps · Synthetic IP locations are illustrative and cannot
          identify a person.
        </p>
        <p>
          PostGIS {data.version} · {data.user.role}
        </p>
      </article>
    );
  return (
    <article>
      {explorer && (
        <>
          <div className="controls">
            {page === 7 && (
              <select
                aria-label="Demo"
                value={name}
                onChange={(e) => {
                  choose(e.target.value);
                  set(null);
                }}
              >
                {[
                  "Tables",
                  "Relations",
                  "Weekly comparison",
                  "As of",
                  "Nearest",
                  "Regions",
                  "Routes",
                  ...(data.user.role !== "Viewer" ? ["Benchmark"] : []),
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
            {name === "As of" && (
              <>
                <label>
                  Valid at (local)
                  <input
                    type="datetime-local"
                    value={valid}
                    onChange={(e) => v(e.target.value)}
                  />
                </label>
                <label>
                  Known at (local)
                  <input
                    type="datetime-local"
                    value={known}
                    onChange={(e) => k(e.target.value)}
                  />
                </label>
              </>
            )}
            <button className="primary" onClick={load}>
              Run query
            </button>
          </div>
          {page === 7 && (
            <details>
              <summary>Entity relationships</summary>
              <pre>
                {
                  "roles 1 ── ∞ users 1 ── ∞ incidents ∞ ── 1 devices\n                           │    ├── 1 incident_categories\n                           │    └── 1 ip_locations (origin)\n                           ├── ∞ incident_versions\n                           ├── ∞ incident_status_history\n                           ├── ∞ security_events\n                           └── ∞ evidence"
                }
              </pre>
            </details>
          )}
          {result && (
            <>
              <pre>{result.sql}</pre>
              <p>
                {result.ms} ms · {result.rows.length} results
              </p>
              {result.rows[0]?.lat != null && (
                <Atlas
                  rows={result.rows}
                  select={(r) => {
                    const item = data.rows.find(
                      (i) => i.number === r.number || i.city === r.city,
                    );
                    if (item) select(item);
                    else fail("No incident in the current area");
                  }}
                />
              )}
              <Grid rows={result.rows} />
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!result && !error && !explorer && <p>Loading…</p>}
      {result && page === 4 && (
        <>
          <h3>Security events</h3>
          <Grid rows={result.logs} />
          <h3>Audit log</h3>
          <Grid rows={result.audit} />
        </>
      )}
      {result && page === 5 && (
        <>
          <p>Attach evidence from an incident.</p>
          <FileList files={result} />
        </>
      )}
      {result && page === 8 && (
        <>
          <h3>Operation history</h3>
          <p>
            Offline reports are held in the reporter’s local SQLite queue until
            sent.
          </p>
          <Grid rows={result.history} />
        </>
      )}
      {result && page === 9 && (
        <>
          <Grid rows={result} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(
                  "users",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                load();
              } catch (err) {
                fail(String(err));
              }
            }}
          >
            <h3>Create account</h3>
            <input
              name="username"
              aria-label="New username"
              placeholder="Username"
              required
            />
            <input
              name="password"
              type="password"
              aria-label="Temporary password"
              placeholder="At least 12 characters"
              minLength={12}
              required
            />
            <select name="role" aria-label="Role">
              <option>Viewer</option>
              <option>Security Analyst</option>
              <option>Administrator</option>
            </select>
            <button>Create account</button>
          </form>
        </>
      )}
    </article>
  );
}
