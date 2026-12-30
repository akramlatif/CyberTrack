import {
  AreaChart,
  Area,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts";
import {
  Activity,
  ShieldAlert,
  RadioTower,
  CircleCheck,
  Network,
  Maximize2,
} from "lucide-react";
import { useState } from "react";
import { Row, colors, count, fmt, time } from "./data";
import { Atlas } from "./Map";

export function Metrics({ rows }: { rows: Row[] }) {
  const resolved = rows.filter((r) =>
    ["Resolved", "Closed"].includes(r.status),
  ).length;
  const items: [string, number, typeof Activity, string][] = [
    ["Total incidents", rows.length, Activity, "#32d8ec"],
    [
      "Critical threats",
      rows.filter((r) => r.severity === "Critical").length,
      ShieldAlert,
      "#ff5269",
    ],
    ["Active incidents", rows.length - resolved, RadioTower, "#ffac52"],
    ["Resolved & closed", resolved, CircleCheck, "#29d9a3"],
    [
      "Unique source IPs",
      new Set(rows.map((r) => r.ip)).size,
      Network,
      "#a58aff",
    ],
  ];
  return (
    <div className="metrics">
      {items.map(([name, n, Icon, color]) => (
        <article key={name}>
          <span style={{ color, background: color + "13" }}>
            <Icon size={21} />
          </span>
          <div>
            {name}
            <b>{fmt(n)}</b>
          </div>
        </article>
      ))}
    </div>
  );
}
function Severity({ rows }: { rows: Row[] }) {
  let end = 0;
  const tally = new Map(count(rows, "severity"));
  const stops = Object.entries(colors).map(([name, c]) => {
    const start = end;
    end += (100 * (tally.get(name) || 0)) / (rows.length || 1);
    return c + " " + start + "% " + end + "%";
  });
  return (
    <article>
      <h3>Severity distribution</h3>
      <div className="distribution">
        <div
          className="ring"
          style={{
            background: rows.length
              ? "conic-gradient(" + stops.join(",") + ")"
              : "#25374c",
          }}
        >
          <div>
            {fmt(rows.length)}
            <small>INCIDENTS</small>
          </div>
        </div>
        <section>
          {Object.entries(colors).map(([s, c]) => (
            <div className="line" key={s}>
              <i style={{ background: c }} />
              {s}
              <b>{fmt(tally.get(s) || 0)}</b>
            </div>
          ))}
        </section>
      </div>
    </article>
  );
}
export function Bars({
  rows,
  field,
  title,
}: {
  rows: Row[];
  field: keyof Row;
  title: string;
}) {
  const entries = count(rows, field).slice(0, 5);
  return (
    <article className="bars">
      <h3>{title}</h3>
      {!rows.length && <p>No data</p>}
      {entries.map(([s, n]) => (
        <div key={s}>
          <span>{s}</span>
          <div>
            <div style={{ width: (100 * n) / entries[0][1] + "%" }} />
          </div>
          <b>{n}</b>
        </div>
      ))}
    </article>
  );
}
function Trend({ rows }: { rows: Row[] }) {
  const [hour, set] = useState(false);
  const bins = new Map<string, number>();
  for (const row of rows) {
    const key = hour
      ? time(row.occurred).slice(11, 13) + ":00"
      : time(row.occurred).slice(0, 10);
    bins.set(key, (bins.get(key) || 0) + 1);
  }
  const data = [...bins]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, Incidents]) => ({
      date: hour ? date : date.slice(5),
      Incidents,
    }));
  return (
    <article className="trend">
      <h3>
        Incident activity
        <select
          aria-label="Interval"
          value={hour ? "hour" : "day"}
          onChange={(e) => set(e.target.value === "hour")}
        >
          <option value="day">Daily</option>
          <option value="hour">Hour of day</option>
        </select>
      </h3>
      {!rows.length ? (
        <p>No matching events</p>
      ) : (
        <ResponsiveContainer width="100%" height={175}>
          <AreaChart data={data} margin={{ right: 15, left: -23, top: 12 }}>
            <defs>
              <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#19d8ed" stopOpacity=".35" />
                <stop offset="1" stopColor="#19d8ed" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="#203047"
              vertical={false}
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              minTickGap={16}
            />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{
                background: "#101e32",
                border: "1px solid #294c67",
              }}
            />
            <Area
              type="monotone"
              dataKey="Incidents"
              stroke="#36ddec"
              strokeWidth={2}
              fill="url(#area)"
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </article>
  );
}
export function Overview({
  rows,
  select,
  go,
  analytics,
}: {
  rows: Row[];
  select: (r: Row) => void;
  go: (n: number) => void;
  analytics: boolean;
}) {
  return (
    <>
      <Metrics rows={rows} />
      <div className="board">
        {!analytics && (
          <article className="mapcard">
            <h3>
              Global threat map{" "}
              <button onClick={() => go(1)} aria-label="Expand map">
                <Maximize2 size={16} />
              </button>
            </h3>
            <Atlas rows={rows} select={select} />
            <div className="legend">
              {Object.entries(colors).map(([s, c]) => (
                <span key={s}>
                  <i style={{ background: c }} />
                  {s}
                </span>
              ))}
              <small>Latest severity per city</small>
            </div>
          </article>
        )}
        <div className="stack">
          <Severity rows={rows} />
          <Bars rows={rows} field="category" title="Top threat categories" />
        </div>
        <Trend rows={rows} />
        <Bars rows={rows} field="country" title="Top countries" />
        {analytics && (
          <>
            <Bars rows={rows} field="ip" title="Frequent sources" />
            <Bars rows={rows} field="status" title="Resolution status" />
          </>
        )}
      </div>
    </>
  );
}
