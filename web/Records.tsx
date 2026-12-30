import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { api, Row, Data, time, colors, states } from "./data";
import { X, Download } from "lucide-react";

export function Grid({
  rows,
  action,
}: {
  rows: any[];
  action?: (row: any) => void;
}) {
  const [page, set] = useState(0);
  const p = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1));
  if (!rows.length) return <p>No records found</p>;
  return (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {Object.keys(rows[0]).map((k) => (
                <th key={k}>{k}</th>
              ))}
              {action && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {rows.slice(p * 12, p * 12 + 12).map((row, i) => (
              <tr key={i}>
                {Object.entries(row).map(([k, v]) => (
                  <td key={k}>{String(v ?? "—")}</td>
                ))}
                {action && (
                  <td>
                    <button onClick={() => action(row)}>Open</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...{ p, set, n: rows.length }} />
    </>
  );
}
function Pager({
  p,
  set,
  n,
}: {
  p: number;
  set: (n: number) => void;
  n: number;
}) {
  return n > 12 ? (
    <footer>
      <button disabled={!p} onClick={() => set(p - 1)}>
        Previous
      </button>
      {p * 12 + 1} – {Math.min(n, p * 12 + 12)} of {n}
      <button disabled={(p + 1) * 12 >= n} onClick={() => set(p + 1)}>
        Next
      </button>
    </footer>
  ) : null;
}
export function Records({
  rows,
  select,
  brief = false,
}: {
  rows: Row[];
  select: (r: Row) => void;
  brief?: boolean;
}) {
  const [page, set] = useState(0);
  const p = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1));
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  function csv() {
    const lines = [
      [
        "Synthetic incident",
        "Title",
        "Country",
        "Severity",
        "Status",
        "Occurred UTC",
        "Source",
      ],
      ...rows.map((r) => [
        String(r.number),
        r.title,
        r.country,
        r.severity,
        r.status,
        time(r.occurred),
        r.ip,
      ]),
    ];
    save(
      new Blob([
        lines
          .map((line) =>
            line
              .map(
                (x) =>
                  '"' +
                  x.replace(/^[=+@\-\s]/, "'$&").replaceAll('"', '""') +
                  '"',
              )
              .join(","),
          )
          .join("\r\n"),
      ]),
      "synthetic.csv",
    );
  }
  return (
    <article className="records">
      <h3>
        {brief ? "Recent security events" : "Incidents · " + rows.length}
        <div className="flex gap-2">
          <button onClick={csv}>
            <Download size={14} />
            CSV
          </button>
          <button onClick={() => print()}>Print PDF</button>
        </div>
      </h3>
      {!rows.length ? (
        <p>No matching incidents</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "ID",
                  "Incident",
                  "Severity",
                  "Origin",
                  "Source IP",
                  "Status",
                  "Time · UTC",
                ].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(printing
                ? rows
                : rows.slice(p * 12, p * 12 + (brief ? 5 : 12))
              ).map((r) => (
                <tr key={r.id} onClick={() => select(r)}>
                  <td>CT-{r.number}</td>
                  <td>
                    <button>{r.title}</button>
                  </td>
                  <td style={{ color: colors[r.severity] }}>● {r.severity}</td>
                  <td>
                    {r.city}, {r.country}
                  </td>
                  <td>{r.ip}</td>
                  <td>{r.status}</td>
                  <td>{time(r.occurred)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!brief && <Pager {...{ p, set, n: rows.length }} />}
    </article>
  );
}
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function FileList({ files }: { files: any[] }) {
  const [img, set] = useState(""),
    [error, fail] = useState("");
  useEffect(
    () => () => {
      if (img) URL.revokeObjectURL(img);
    },
    [img],
  );
  async function open(f: any, preview = false) {
    try {
      const blob = await api("files/" + f.id);
      if (preview) set(URL.createObjectURL(blob));
      else save(blob, f.filename);
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <>
      {error}
      {!files.length && <p>No evidence attached</p>}
      {files.map((f) => (
        <section className="file" key={f.id}>
          {f.number && "CT-" + f.number + " · "}
          {f.filename} · {f.bytes} B<small>SHA-256 {f.sha256}</small>
          <div className="flex gap-2">
            <button onClick={() => open(f)}>Download</button>
            {f.mime.startsWith("image") && (
              <button onClick={() => open(f, true)}>Preview</button>
            )}
          </div>
        </section>
      ))}
      {img && (
        <>
          <img src={img} alt="Evidence preview" />
          <button onClick={() => set("")}>Close preview</button>
        </>
      )}
    </>
  );
}

export function Drawer({
  row,
  data,
  close,
  refresh,
}: {
  row: Row | null;
  data: Data;
  close: () => void;
  refresh: () => void;
}) {
  const [detail, set] = useState<any>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const edit = ["Administrator", "Security Analyst"].includes(data.user.role);
  function load() {
    if (row)
      api("incidents/" + row.id)
        .then(set)
        .catch((e) => fail(String(e)));
  }
  useEffect(() => {
    load();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>, upload = false) {
    e.preventDefault();
    wait(true);
    fail("");
    const form = new FormData(e.currentTarget);
    try {
      if (upload && row) {
        await api("files/" + row.id, form);
        load();
        return;
      }
      const values: any = Object.fromEntries(form);
      for (const k of ["occurred", "effective"])
        if (k in values)
          values[k] = values[k] ? new Date(values[k]).toISOString() : null;
      const result = await api(
        "incidents" + (row ? "/" + row.id : ""),
        { ...values, revision: row?.revision, operation: crypto.randomUUID() },
        row ? "PATCH" : "POST",
      );
      if (result.result === "Conflict")
        throw Error("Conflict. Reopen the latest revision before editing.");
      refresh();
      close();
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="shade" onClick={close}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Incident"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>
          {row ? "CT-" + row.number : "New synthetic incident"}
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </h3>
        {row && (
          <>
            <h2>{row.title}</h2>
            <p>
              {row.city}, {row.country} · {row.lat}, {row.lng}
              <br />
              {row.ip} → {row.host} ({row.target})<br />
              {row.category} · {row.severity} · {row.username}
              <br />
              Occurred {time(row.occurred)} UTC
              <br />
              Recorded {time(row.recorded)} UTC
              <br />
              {detail?.source} · {detail?.uncertainty}
            </p>
          </>
        )}
        {(!row || detail) && edit && (
          <form onSubmit={(submitEvent) => submit(submitEvent)}>
            {!row ? (
              <>
                <label>
                  Title
                  <input required maxLength={140} name="title" />
                </label>
                <label>
                  Category
                  <select name="category">
                    {data.categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Severity
                  <select name="severity">
                    {Object.keys(colors).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Origin
                  <select name="origin">
                    {data.cities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.city}, {c.country}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Source IP
                  <input required name="src" defaultValue="192.0.2.12" />
                </label>
                <label>
                  Destination
                  <select name="device">
                    {data.devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} · {d.ip}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Occurred · local time
                  <input
                    required
                    type="datetime-local"
                    name="occurred"
                    defaultValue={new Date(
                      Date.now() - new Date().getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 16)}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Status
                  <select name="status" defaultValue={row.status}>
                    {states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Effective · local time (default now)
                  <input type="datetime-local" name="effective" />
                </label>
              </>
            )}
            <label>
              Description
              <textarea
                name="description"
                defaultValue={detail?.description}
                maxLength={3000}
              />
            </label>
            <button disabled={busy} className="primary">
              {row ? "Save revision" : "Create incident"}
            </button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        {detail && data.user.role === "Dashboard Viewer" && (
          <p>{detail.description}</p>
        )}
        {detail && data.user.role !== "Dashboard Viewer" && (
          <>
            <h3>Evidence</h3>
            <FileList files={detail.files} />
            {edit && (
              <form onSubmit={(e) => submit(e, true)}>
                <input
                  aria-label="Evidence file"
                  type="file"
                  required
                  name="file"
                  accept=".pdf,.jpg,.jpeg,.png,.log,.txt"
                />
                <button disabled={busy}>
                  Upload · {data.uploadMiB ?? 5} MiB max
                </button>
              </form>
            )}
            <h3>Version history</h3>
            <Grid rows={detail.versions} />
            <h3>Events</h3>
            <Grid rows={detail.logs} />
          </>
        )}
      </aside>
    </div>
  );
}
