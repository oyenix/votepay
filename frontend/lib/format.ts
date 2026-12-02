// File: frontend/lib/format.ts
import type { Money } from "./types";

export function naira(value: Money | null | undefined, decimals = 2): string {
  const n = Number(value ?? 0);
  return (
    "₦" +
    n.toLocaleString("en-NG", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  );
}

export function nairaWhole(value: Money | null | undefined): string {
  return naira(Math.round(Number(value ?? 0)), 0);
}

export function fmtNumber(n: number): string {
  return n.toLocaleString("en-NG");
}

/** 12 Dec 2026, 6:00 PM */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const time = d
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    .toUpperCase();
  return `${date}, ${time}`;
}

export function fmtTime(d: Date): string {
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

const GRADIENTS = [
  "from-[#C6FF3D] to-[#4CC9FF]",
  "from-[#FF5CA8] to-[#8B5CF6]",
  "from-[#FFD23F] to-[#FF5CA8]",
  "from-[#8B5CF6] to-[#4CC9FF]",
  "from-[#4CC9FF] to-[#C6FF3D]",
  "from-[#FF9F1C] to-[#FFD23F]",
];

export function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return GRADIENTS[Math.abs(h) % GRADIENTS.length];
}

/** ISO → value for <input type="datetime-local"> */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

/** <input type="datetime-local"> value → ISO with timezone */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  return new Date(v).toISOString();
}

export function countdown(target: string, now: number): string | null {
  const ms = new Date(target).getTime() - now;
  if (ms <= 0) return null;
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (x: number) => String(x).padStart(2, "0");
  if (d > 0) return `${d}d ${h}h ${pad(m)}m`;
  return `${h}h ${pad(m)}m ${pad(s)}s`;
}

/** "just now", "5m ago", "3h ago", "2d ago", then the date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}