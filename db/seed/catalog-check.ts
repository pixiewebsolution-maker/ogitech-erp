// Validates docs/service-catalog.csv: every service has a unique code, contiguous numbering per family and a category.
// Fails (exit 1) on any problem so a bad catalog can never reach the seed. Run: npm run catalog:check
import { readFileSync } from "node:fs";
import { parseCsv, stripBom } from "./csv";

const EXPECTED: Record<string, number> = {
  NDT: 25, CIV: 25, CAL: 100, PRT: 26, UWI: 60, SWD: 30, SIN: 187, PPE: 75, TRN: 25, WQA: 4, AIM: 6,
};

const rows = parseCsv(stripBom(readFileSync("docs/service-catalog.csv", "utf8")));
const [header, ...data] = rows;
const col = (n: string) => header.indexOf(n);
const problems: string[] = [];
const seen = new Set<string>();
const byFamily = new Map<string, number[]>();

for (const r of data) {
  const code = r[col("code")];
  if (!/^[A-Z]{3}-\d{3}$/.test(code)) { problems.push(`bad code format: ${code}`); continue; }
  if (seen.has(code)) problems.push(`duplicate code: ${code}`);
  seen.add(code);
  if (!r[col("category")]) problems.push(`${code}: missing category`);
  if (!r[col("service_name")]) problems.push(`${code}: missing name`);
  const prefix = code.slice(0, 3);
  byFamily.set(prefix, [...(byFamily.get(prefix) ?? []), Number(code.slice(4))]);
}
for (const [prefix, n] of Object.entries(EXPECTED)) {
  const nums = (byFamily.get(prefix) ?? []).sort((a, b) => a - b);
  if (nums.length !== n) problems.push(`${prefix}: expected ${n} services, found ${nums.length}`);
  nums.forEach((v, i) => { if (v !== i + 1) problems.push(`${prefix}: numbering gap at ${i + 1}`); });
}
for (const prefix of byFamily.keys()) if (!(prefix in EXPECTED)) problems.push(`unexpected family ${prefix}`);

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`Service catalog OK: ${data.length} services, ${byFamily.size} families.`);
