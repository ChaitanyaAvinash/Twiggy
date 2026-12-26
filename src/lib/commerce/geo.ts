/** Default delivery point per city, used until the user gives an exact location. */
export const CITIES: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, address: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.076, lng: 72.8777, address: "Bandra Kurla Complex, Mumbai" },
  Delhi: { lat: 28.6139, lng: 77.209, address: "Connaught Place, Delhi" },
  Hyderabad: { lat: 17.385, lng: 78.4867, address: "Abids, Hyderabad" },
  Chennai: { lat: 13.0827, lng: 80.2707, address: "Park Town, Chennai" },
  Pune: { lat: 18.5204, lng: 73.8567, address: "Shivajinagar, Pune" },
};

const ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune",
};

export function normalizeCity(input: string): string | null {
  const key = input.trim().toLowerCase();
  return ALIASES[key] ?? Object.keys(CITIES).find((c) => c.toLowerCase() === key) ?? null;
}

type Point = { lat: number; lng: number };

export function distanceKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const ROAD_FACTOR = 1.3; // roads are longer than a straight line
const SPEED_KMPH = 25; // two-wheeler in city traffic

export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / SPEED_KMPH) * 60);
}
