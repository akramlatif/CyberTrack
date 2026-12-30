export type Row = {
  id: string;
  number: number;
  title: string;
  category: string;
  status: string;
  severity: string;
  host: string;
  ip: string;
  target: string;
  origin: number;
  username: string;
  occurred: string;
  recorded: string;
  lat: number;
  lng: number;
  dest_lat: number | null;
  dest_lng: number | null;
  city: string;
  country: string;
  revision: number;
};
export type Data = {
  rows: Row[];
  cities: {
    id: number;
    city: string;
    country: string;
    lat: number;
    lng: number;
  }[];
  regions: string[];
  categories: string[];
  devices: { id: number; name: string; ip: string }[];
  user: { username: string; role: string };
  version: string;
  uploadMiB: number;
  last: string | null;
};
export const colors: Record<string, string> = {
  Critical: "#ff5269",
  High: "#ff924b",
  Medium: "#ffce56",
  Low: "#42a5ff",
};
export const states = ["Open", "Under Investigation", "Resolved", "Closed"];
export const fmt = (n: number) => n.toLocaleString("en-US");
export const time = (s: string) =>
  new Date(s).toISOString().slice(0, 16).replace("T", " ");
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const form = body instanceof FormData;
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + sessionStorage.token,
      ...(form ? {} : { "Content-Type": "application/json" }),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (r.status === 401 && path !== "login") {
    sessionStorage.removeItem("token");
    location.reload();
  }
  if (!r.ok)
    throw Error((await r.json().catch(() => null))?.detail || "Request failed");
  return method === "GET" && path.startsWith("files/") ? r.blob() : r.json();
}
export function count(rows: Row[], k: keyof Row) {
  const counts = new Map<string, number>();
  rows.forEach((r) => {
    const v = String(r[k]);
    counts.set(v, (counts.get(v) || 0) + 1);
  });
  return [...counts].sort((a, b) => b[1] - a[1]);
}
