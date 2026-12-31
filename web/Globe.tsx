import { useEffect, useRef, useState } from "react";
import { Crosshair, Minus, Plus, Route, Play, Pause, X } from "lucide-react";
import { colors, Row } from "./data";

type Earth = GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
type Point = [number, number, number];
const rad = Math.PI / 180;
const { sin, cos, hypot } = Math;
function point(lat: number, lng: number): Point {
  return [
    cos(lat * rad) * sin(lng * rad),
    sin(lat * rad),
    cos(lat * rad) * cos(lng * rad),
  ];
}
// Interpolate in the plane of the great circle so routes cross the date line naturally.
function arc(a: Point, b: Point) {
  const dot = a.reduce((sum, x, i) => sum + x * b[i], 0);
  const tangent = b.map((x, i) => x - a[i] * dot);
  const length = hypot(...tangent);
  if (length < 1e-8) return [];
  const angle = Math.atan2(length, dot);
  return Array.from({ length: 81 }, (_, i) => {
    const t = i / 80,
      radius = 1 + 0.19 * sin(Math.PI * t) * Math.min(1, angle);
    return a.map(
      (x, j) =>
        radius * (x * cos(angle * t) + (tangent[j] * sin(angle * t)) / length),
    ) as Point;
  });
}

let land: { dots: Point[]; borders: Point[][] } | undefined;
function geography(countries: Earth) {
  if (land) return land;
  const mask = document.createElement("canvas");
  mask.width = 1440;
  mask.height = 720;
  const ctx = mask.getContext("2d")!;
  const borders: Point[][] = [];
  for (const { geometry: g } of countries.features) {
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
      ctx.beginPath();
      for (const ring of poly) {
        borders.push(ring.map(([x, y]) => point(y, x)));
        ring.forEach(([x, y], i) =>
          ctx[i ? "lineTo" : "moveTo"]((180 + x) * 4, (90 - y) * 4),
        );
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
  }
  const pixels = ctx.getImageData(0, 0, 1440, 720).data;
  const dots: Point[] = [];
  for (let lat = -89; lat < 90; lat += 1.15) {
    for (let lng = -180; lng < 180; lng += 1.15 / cos(lat * rad)) {
      if (
        pixels[
          4 *
            (Math.floor((90 - lat) * 4) * 1440 + Math.floor((180 + lng) * 4)) +
            3
        ] > 95
      )
        dots.push(point(lat, lng));
    }
  }
  return (land = { dots, borders });
}
const grid = Array.from({ length: 17 }, (_, i) =>
  Array.from({ length: 181 }, (_, j) =>
    i < 12 ? point(j - 90, i * 30) : point((i - 14) * 30, j * 2),
  ),
);
const initial = () => ({ lng: 52, lat: 24, zoom: 1 });
export function Globe({
  rows,
  select,
  large,
  countries,
}: {
  rows: Row[];
  select: (r: Row) => void;
  large?: boolean;
  countries: Earth;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    base = useRef<HTMLCanvasElement>(null);
  const view = useRef(initial()),
    draw = useRef(() => {});
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const [routes, toggle] = useState(true);
  const [spin, rotate] = useState(false);
  const [active, open] = useState<Row[] | null>(null);
  const [motion, allow] = useState(false);
  const [hint, hover] = useState("");
  const hits = useRef<{ x: number; y: number; list: Row[] }[]>([]);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () =>
      allow(!media.matches && document.body.dataset.motion !== "off");
    sync();
    media.addEventListener("change", sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-motion"],
    });
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);
  useEffect(() => {
    open(null);
    hover("");
    const first = rows[0];
    if (first && rows.every((r) => r.lat === first.lat && r.lng === first.lng))
      view.current = { lat: first.lat, lng: first.lng, zoom: 1 };
  }, [rows]);
  useEffect(() => {
    const globe = base.current!,
      surface = canvas.current!;
    const ctx = globe.getContext("2d")!,
      fx = surface.getContext("2d")!;
    const { dots, borders } = geography(countries);
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const key = row.lat + "," + row.lng;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }
    const sites = [...groups.values()].map((list) => ({
      list,
      p: point(list[0].lat, list[0].lng),
    }));
    const paths: { points: Point[]; color: string }[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      if (r.dest_lat == null || r.dest_lng == null) continue;
      const key = [r.lat, r.lng, r.dest_lat, r.dest_lng].join();
      if (seen.has(key)) continue;
      seen.add(key);
      const points = arc(point(r.lat, r.lng), point(r.dest_lat, r.dest_lng));
      if (points.length)
        paths.push({ points, color: colors[r.severity] || "#51ebff" });
      if (paths.length === 16) break;
    }
    let w = 0,
      h = 0,
      frame = 0,
      last = 0,
      dirty = true,
      visible = true;
    let projected: { color: string; points: ([number, number] | null)[] }[] =
      [];
    function paint(now: number) {
      const v = view.current;
      if (spin && motion) {
        v.lng += Math.min(60, now - last) * 0.006;
        dirty = true;
      }
      last = now;
      const cx = w / 2,
        cy = h / 2 + (w < 500 ? 10 : 0),
        radius = Math.min(w - 32, h - (w < 500 ? 64 : 36)) * 0.46 * v.zoom;
      if (radius < 1) return;
      if (dirty) {
        dirty = false;
        const a = v.lng * rad,
          b = v.lat * rad,
          sa = sin(a),
          ca = cos(a),
          sb = sin(b),
          cb = cos(b);
        function project(
          [x, y, z]: Point,
          raised = false,
        ): [number, number] | null {
          const depth = x * sa + z * ca,
            u = x * ca - z * sa,
            t = depth * sb - y * cb;
          if (depth * cb + y * sb < 0 && (!raised || u * u + t * t <= 1))
            return null;
          return [cx + radius * u, cy + radius * t];
        }
        ctx.clearRect(0, 0, w, h);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        const sea = ctx.createRadialGradient(
          cx - radius * 0.32,
          cy - radius * 0.44,
          0,
          cx,
          cy,
          radius,
        );
        sea.addColorStop(0, "#184465");
        sea.addColorStop(0.8, "#071a34");
        sea.addColorStop(0.97, "#0c3051");
        sea.addColorStop(1, "#19618a");
        ctx.fillStyle = sea;
        ctx.shadowColor = "#13bfff99";
        ctx.shadowBlur = 25;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#66ddff";
        ctx.lineWidth = 1;
        ctx.stroke();
        function lines(lines: Point[][], color: string) {
          ctx.beginPath();
          for (const line of lines) {
            let pen = false;
            for (const p of line) {
              const xy = project(p);
              if (xy) ctx[pen ? "lineTo" : "moveTo"](...xy);
              pen = !!xy;
            }
          }
          ctx.lineWidth = 0.65;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
        lines(grid, "#71cfff38");
        const size = Math.max(0.85, radius * 0.008);
        ctx.fillStyle = "#41c8e8a3";
        for (const p of dots) {
          const xy = project(p);
          if (xy) ctx.fillRect(xy[0] - size / 2, xy[1] - size / 2, size, size);
        }
        lines(borders, "#69dfff91");
        hits.current = [];
        for (const s of sites) {
          const xy = project(s.p);
          if (xy) hits.current.push({ x: xy[0], y: xy[1], list: s.list });
        }
        projected = routes
          ? paths.map((path) => ({
              color: path.color,
              points: path.points.map((p) => project(p, true)),
            }))
          : [];
      }
      fx.clearRect(0, 0, w, h);
      function glow(x: number, y: number, color: string, r: number) {
        fx.fillStyle = color;
        fx.shadowColor = color;
        fx.shadowBlur = 10;
        fx.beginPath();
        fx.arc(x, y, r, 0, Math.PI * 2);
        fx.fill();
        fx.shadowBlur = 0;
        fx.fillStyle = "white";
        fx.beginPath();
        fx.arc(x, y, r * 0.45, 0, Math.PI * 2);
        fx.fill();
      }
      projected.forEach(({ points, color }, i) => {
        const head = Math.floor((now / 35 + i * 23) % 106);
        fx.strokeStyle = color;
        let pen = false;
        fx.beginPath();
        for (const p of points) {
          if (p) fx[pen ? "lineTo" : "moveTo"](...p);
          pen = !!p;
        }
        fx.globalAlpha = 0.54;
        fx.lineWidth = 1.2;
        fx.stroke();
        if (motion) {
          for (let j = Math.max(1, head - 14); j <= Math.min(80, head); j++) {
            const p = points[j - 1],
              q = points[j];
            if (!p || !q) continue;
            fx.lineWidth = 2.4;
            fx.globalAlpha = 1 - (head - j) / 15;
            fx.beginPath();
            fx.moveTo(...p);
            fx.lineTo(...q);
            fx.stroke();
          }
          fx.globalAlpha = 1;
          const p = points[head];
          if (p) glow(...p, color, 2.7);
        }
        fx.globalAlpha = 1;
      });
      hits.current.forEach(({ x, y, list }, i) => {
        const color = colors[list[0].severity] || "#51ebff";
        const phase = motion ? (now / 1900 + i * 0.23) % 1 : 0.32;
        fx.beginPath();
        fx.arc(x, y, 5 + phase * 10, 0, Math.PI * 2);
        fx.strokeStyle = color;
        fx.lineWidth = 1;
        fx.globalAlpha = 1 - phase;
        fx.stroke();
        fx.globalAlpha = 1;
        glow(x, y, color, 3.8);
      });
    }
    function tick(now: number) {
      frame = 0;
      if (!visible) return;
      if (dirty || now - last >= 32) paint(now);
      if (motion && (spin || sites.length)) frame = requestAnimationFrame(tick);
    }
    draw.current = () => {
      dirty = true;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const resize = new ResizeObserver(() => {
      w = surface.clientWidth;
      h = surface.clientHeight;
      const ratio = Math.min(2, devicePixelRatio);
      for (const el of [globe, surface]) {
        el.width = w * ratio;
        el.height = h * ratio;
        el.getContext("2d")!.scale(ratio, ratio);
      }
      draw.current();
    });
    resize.observe(surface);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      draw.current();
    });
    observer.observe(surface);
    return () => {
      resize.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [rows, countries, spin, motion, routes]);

  function stop() {
    rotate(false);
    open(null);
    hover("");
  }
  function move(dx: number, dy: number) {
    const v = view.current;
    v.lng += dx;
    v.lat = Math.max(-90, Math.min(90, v.lat + dy));
    draw.current();
  }
  function zoom(factor: number) {
    stop();
    view.current.zoom = Math.max(0.72, Math.min(6, view.current.zoom * factor));
    draw.current();
  }
  function nearby(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const dist = (p: { x: number; y: number }) =>
      hypot(e.clientX - rect.left - p.x, e.clientY - rect.top - p.y);
    return hits.current
      .filter((p) => dist(p) < 13)
      .sort((a, b) => dist(a) - dist(b));
  }
  const tools = [
    [Plus, "Zoom in", () => zoom(1.3)],
    [Minus, "Zoom out", () => zoom(1 / 1.3)],
    [
      Crosshair,
      "Reset world view",
      () => {
        stop();
        view.current = initial();
        draw.current();
      },
    ],
    [Route, "Toggle routes", () => toggle(!routes)],
    [
      spin ? Pause : Play,
      spin ? "Pause rotation" : "Auto rotate",
      () => {
        open(null);
        rotate(!spin);
      },
    ],
  ] as const;
  return (
    <div className={"atlas cosmic " + (large ? "big" : "")}>
      <canvas ref={base} aria-hidden="true" />
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Incident globe. Drag or use arrow keys to spin. Use plus and minus to zoom. Select a city or use the records table."
        onKeyDown={(e) => {
          const dirs: Record<string, [number, number]> = {
            ArrowLeft: [-12, 0],
            ArrowRight: [12, 0],
            ArrowUp: [0, 10],
            ArrowDown: [0, -10],
          };
          if (dirs[e.key]) {
            e.preventDefault();
            stop();
            move(...dirs[e.key]);
          }
          if (e.key === "+" || e.key === "=") zoom(1.3);
          if (e.key === "-") zoom(1 / 1.3);
          if (e.key === "Escape") stop();
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          stop();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            moved: false,
            x: e.clientX,
            y: e.clientY,
          };
        }}
        onPointerMove={(e) => {
          if (!e.isPrimary) return;
          const d = drag.current;
          if (d) {
            if (!d.moved && hypot(d.x - e.clientX, d.y - e.clientY) < 4) return;
            d.moved = true;
            const scale =
              140 /
              (Math.min(
                e.currentTarget.clientWidth,
                e.currentTarget.clientHeight,
              ) *
                view.current.zoom);
            move((d.x - e.clientX) * scale, (e.clientY - d.y) * scale);
            d.x = e.clientX;
            d.y = e.clientY;
          } else {
            const hit = nearby(e)[0];
            hover(
              hit
                ? hit.list[0].city + " · " + hit.list.length + " incidents"
                : "",
            );
          }
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerLeave={() => hover("")}
        onPointerUp={(e) => {
          if (drag.current?.id !== e.pointerId || drag.current.moved) return;
          const near = nearby(e);
          if (near.length) open(near.flatMap((p) => p.list));
        }}
      />
      <div className="maptools">
        {tools.map(([Icon, label, fn], i) => (
          <button
            key={i}
            onClick={fn}
            title={label}
            aria-label={label}
            disabled={i === 4 && !motion}
            aria-pressed={i === 3 ? routes : i === 4 ? spin : undefined}
          >
            <Icon size={15} />
          </button>
        ))}
      </div>
      <span className="globe-hint">{hint || "Drag to rotate"}</span>
      <small className="credit">Natural Earth · Synthetic incidents</small>
      {!rows.length && <div className="empty">No matching locations</div>}
      {active && (
        <section
          className="city-list"
          onKeyDown={(e) => {
            if (e.key === "Escape") open(null);
          }}
        >
          <button
            autoFocus
            aria-label="Close incidents"
            onClick={() => open(null)}
          >
            <X size={14} />
          </button>
          <strong>{active.length} incidents</strong>
          {active.map((r, i) => (
            <button
              key={i}
              onClick={() => {
                open(null);
                select(r);
              }}
            >
              <span style={{ color: colors[r.severity] }}>{r.city}</span>{" "}
              {r.title ? "#" + r.number + " " + r.title : ""}
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
