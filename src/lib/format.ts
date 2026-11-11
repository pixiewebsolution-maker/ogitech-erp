const TZ = "Asia/Riyadh";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
const dateOnly = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: TZ });
const number = new Intl.NumberFormat("en-US");

export const fmtDateTime = (d: Date | string | null | undefined) => (d ? dateTime.format(new Date(d)) : "—");
export const fmtDate = (d: Date | string | null | undefined) => (d ? dateOnly.format(new Date(d)) : "—");
export const fmtNumber = (n: number | string | null | undefined) => (n === null || n === undefined ? "—" : number.format(Number(n)));

/** Whole days from today (Riyadh) until a date; negative when past. */
export function daysUntil(date: string | Date | null | undefined): number | null {
  if (!date) return null;
  const d = typeof date === "string" ? date.slice(0, 10) : date.toISOString().slice(0, 10);
  const today = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date()) + "T00:00:00Z").getTime();
  return Math.round((new Date(d + "T00:00:00Z").getTime() - today) / 86_400_000);
}

export const fmtTime = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(d)) : "—";

export const todayRiyadh = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());

const moneyFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const moneyFmt2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Saudi riyals. pg returns numeric columns as strings, which are accepted here. */
export const fmtMoney = (n: number | string | null | undefined, exact = false) =>
  n === null || n === undefined ? "—" : `SAR ${(exact ? moneyFmt2 : moneyFmt).format(Number(n))}`;

export const fmtBytes = (n: number | string) => {
  const b = Number(n);
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
};
