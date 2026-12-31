import { useEffect, useRef, useState } from "react";
import { Globe } from "./Globe";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import world from "world-atlas/countries-110m.json";
import { feature } from "topojson-client";
import { colors, Row } from "./data";
import { Crosshair, Minus, Plus, Route } from "lucide-react";

const countries = feature(
  world as any,
  world.objects.countries as any,
) as unknown as GeoJSON.FeatureCollection<
  GeoJSON.Polygon | GeoJSON.MultiPolygon
>;
// Restore the eastern copy of the shared ±180° seam before planar projection.
for (const { geometry } of countries.features) {
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons)
    for (const ring of polygon) {
      if (
        ring.some(([x]) => x > 170) &&
        ring.some(([x]) => x < -170) &&
        !ring.some(([, y]) => y < -60)
      ) {
        for (const point of ring) if (point[0] < 0) point[0] += 360;
      }
    }
}
function fit(map: L.Map) {
  map.fitBounds(
    [
      [-55, -168],
      [78, 177],
    ],
    { animate: false, padding: [4, 4] },
  );
}
export function Atlas(props: {
  rows: Row[];
  select: (r: Row) => void;
  large?: boolean;
}) {
  const [flat, setFlat] = useState(false);
  return (
    <div className="map-view">
      {flat ? (
        <FlatMap {...props} />
      ) : (
        <Globe {...props} countries={countries} />
      )}
      <button className="view-switch" onClick={() => setFlat(!flat)}>
        {flat ? "3D globe" : "Flat map"}
      </button>
    </div>
  );
}
function FlatMap({
  rows,
  select,
  large = false,
}: {
  rows: Row[];
  select: (r: Row) => void;
  large?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null),
    ref = useRef<L.Map | null>(null);
  const [routes, setRoutes] = useState(true);
  const callback = useRef(select);
  callback.current = select;
  useEffect(() => {
    const map = L.map(root.current!, {
      zoomSnap: 0,
      zoomDelta: 0.5,
      crs: L.CRS.EPSG4326,
      zoomControl: false,
      scrollWheelZoom: false,
      minZoom: -1,
      maxZoom: 9,
      attributionControl: false,
    });
    ref.current = map;
    L.geoJSON(countries, {
      interactive: false,
      style: {
        color: "#345b79",
        weight: 0.65,
        fillColor: "#173854",
        fillOpacity: 0.92,
        opacity: 1,
      },
    }).addTo(map);
    fit(map);
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      fit(map);
    });
    ro.observe(root.current!);
    return () => {
      ro.disconnect();
      map.remove();
    };
  }, []);
  useEffect(() => {
    const map = ref.current!;
    const group = L.layerGroup().addTo(map);
    const sites = new Map<number, Row[]>();
    for (const r of rows) {
      const key = r.origin ?? r.lat * 1000 + r.lng;
      if (!sites.has(key)) sites.set(key, []);
      sites.get(key)!.push(r);
    }
    const pins = L.markerClusterGroup({
      maxClusterRadius: 23,
      showCoverageOnHover: false,
      animate: false,
      iconCreateFunction: (c) => {
        const list = c.getAllChildMarkers();
        const total = list.reduce((s, m) => s + Number(m.options.alt), 0);
        return L.divIcon({
          className: "cluster",
          html: String(total),
          iconSize: [32, 32],
        });
      },
    });
    for (const list of sites.values()) {
      const r = list[0],
        color = colors[r.severity] || "#30e3eb";
      const marker = L.marker([r.lat, r.lng], {
        alt: String(list.length),
        title: r.city + " · " + list.length,
        icon: L.divIcon({
          className: "pulse",
          html: '<i style="color:' + color + '"></i>',
          iconSize: [18, 18],
        }),
      });
      const panel = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = r.city + " · " + list.length + " records";
      panel.append(heading);
      for (const item of list) {
        const btn = document.createElement("button");
        btn.textContent = item.title
          ? "#" + item.number + " " + item.title
          : item.city;
        btn.onclick = () => callback.current(item);
        panel.append(btn);
      }
      marker
        .bindPopup(panel, { maxHeight: 160, minWidth: 200 })
        .bindTooltip(r.city + " · " + list.length + " records");
      pins.addLayer(marker);
    }
    if (routes)
      for (const r of rows
        .filter(
          (x) =>
            x.dest_lat != null &&
            x.dest_lng != null &&
            Math.abs(x.lng - x.dest_lng) < 175 &&
            (x.lng !== x.dest_lng || x.lat !== x.dest_lat),
        )
        .slice(0, 12)) {
        const path: L.LatLngTuple[] = Array.from({ length: 51 }, (_, i) => {
          const t = i / 50;
          return [
            r.lat +
              (r.dest_lat! - r.lat) * t +
              Math.sin(Math.PI * t) *
                Math.min(26, Math.abs(r.lng - r.dest_lng!) * 0.22),
            r.lng + (r.dest_lng! - r.lng) * t,
          ];
        });
        L.polyline(path, {
          interactive: false,
          color: colors[r.severity] || "#35d8f4",
          weight: 1.2,
          opacity: 0.65,
          className: "arc",
        }).addTo(group);
      }
    group.addLayer(pins);
    return () => {
      group.remove();
    };
  }, [rows, routes]);
  return (
    <div className={"atlas " + (large ? "big" : "")}>
      <div
        ref={root}
        className="world"
        aria-label="Synthetic geographic incident map"
      />
      <div className="maptools">
        {[
          [Plus, "Zoom in", () => ref.current!.zoomIn()],
          [Minus, "Zoom out", () => ref.current!.zoomOut()],
          [Crosshair, "Reset world view", () => fit(ref.current!)],
          [Route, "Toggle routes", () => setRoutes(!routes)],
        ].map(([Icon, label, fn]: any) => (
          <button
            key={label}
            title={label}
            aria-label={label}
            aria-pressed={Icon === Route ? routes : undefined}
            onClick={fn}
          >
            <Icon size={15} />
          </button>
        ))}
      </div>
      <small className="credit">Natural Earth · Synthetic city locations</small>
      {!rows.length && <div className="empty">No matching locations</div>}
    </div>
  );
}
