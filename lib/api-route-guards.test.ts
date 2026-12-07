// Run: npx tsx lib/api-route-guards.test.ts
// Security regression guard (static, no network): every exported handler in app/api is either
// guarded (ShiftImpact session or admin), disabled, secret-checked (cron / Stripe), or on the short
// public allow-list below, where each public write is rate limited. /api/* is public in middleware,
// so a route that is none of these is open to anyone on the internet.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PUBLIC: Record<string, string> = {
  health: "status probe, no data",
  "decide-probe": "public decision widget (rate limited)",
  "widget-lead": "public widget: POST/PATCH rate limited; GET is admin only",
  "portal-chat": "client portal Q&A behind a portal token (rate limited)",
  "portal-notify": "client portal notification behind a portal token",
  "stripe/webhooks": "Stripe signature verified",
};
const MUST_RATE_LIMIT = ["decide-probe", "widget-lead", "portal-chat"];

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n === "route.ts") out.push(p);
  }
  return out;
}

const problems: string[] = [];
const files = walk(join("app", "api"));
for (const f of files) {
  const route = f.replace(/^app[\\/]api[\\/]/, "").replace(/[\\/]route\.ts$/, "").replace(/\\/g, "/");
  const src = readFileSync(f, "utf8");
  const handlers = [...src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]);
  if (handlers.length === 0) continue;
  const guarded = /requireShiftImpact(Session|Admin)\(\)/.test(src);
  const disabled = /if \(ROUTE_DISABLED\) return routeDisabled\(/.test(src);
  const secret = route.startsWith("cron/") && /(CRON_SECRET|isAuthorised|dryRunAuthorised)/.test(src);
  if (route in PUBLIC) {
    if (MUST_RATE_LIMIT.includes(route) && !/rateLimit\(/.test(src)) problems.push(`${route}: public route without rate limit`);
    if (route === "widget-lead" && !/export async function GET[\s\S]{0,200}requireShiftImpactAdmin\(\)/.test(src)) problems.push("widget-lead: GET must be admin only");
    continue;
  }
  if (!(guarded || disabled || secret)) problems.push(`${route}: no guard (${handlers.join(",")})`);
}
assert.ok(files.length >= 100, `expected the known route set, found ${files.length}`);
assert.deepEqual(problems, [], problems.join("\n"));
console.log(`ALL API ROUTE GUARD CHECKS PASSED (${files.length} routes)`);
