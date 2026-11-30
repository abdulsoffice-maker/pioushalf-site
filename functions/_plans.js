// The ONE place prices live. Totals are what the member pays once, GST-inclusive in India, no GST abroad.
// inr = rupees, usd = dollars. Monthly rates are shown for comparison only.
export const PLANS = {
  nikah:    { months: 3,  inr: 599,  usd: 7,  name: "PiousHalf Nikah (3 months)",          limited: true },
  barakah:  { months: 6,  inr: 899,  usd: 10, name: "PiousHalf Barakah Nikah (6 months)",  limited: true },
  merciful: { months: 12, inr: 1299, usd: 15, name: "PiousHalf Merciful Nikah (12 months)", limited: true },
};
// Names for orders saved under earlier price lists (so old invoices and the admin list still read correctly).
const LEGACY = { founding: "Founding Member (old)", launch: "Launch Offer (12 months, old)", standard: "Standard Marriage (1 month, old)", premium: "Premium Marriage (6 months, old)", plus: "Premium Marriage Plus (12 months, old)" };
export const PLAN_LABELS = { ...LEGACY, ...Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, p.name])) };

// Merciful Offer: these prices hold for the first LAUNCH_CAP paid members, and only until LAUNCH_ENDS (YYYY-MM-DD). Both are in wrangler.toml.
export async function launchStatus(env) {
  const cap = Number(env.LAUNCH_CAP || 1000), ends = env.LAUNCH_ENDS || "";
  const keys = Object.keys(PLANS), marks = keys.map((_, i) => `?${i + 1}`).join(",");
  const row = await env.DB.prepare(`SELECT COUNT(*) AS c FROM orders WHERE plan IN (${marks}) AND status = 'paid'`).bind(...keys).first();
  const taken = row ? row.c : 0;
  const today = new Date().toISOString().slice(0, 10);
  const open = taken < cap && (!ends || today <= ends);
  return { open, cap, remaining: Math.max(0, cap - taken), ends: ends || null };
}

// Merciful free windows: FREE_WINDOWS = "start|end|label;start|end|label" (YYYY-MM-DD, both days included).
// Inside a window everyone browses without limit. Dates follow the Hijri calendar and can be moved in wrangler.toml.
export function freeWindow(env, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  for (const w of String(env.FREE_WINDOWS || "").split(";")) {
    const [start, end, label] = w.split("|");
    if (start && end && today >= start && today <= end) return { active: true, start, end, label: label || "Merciful Offer" };
  }
  return { active: false };
}

// The sister discount was withdrawn when the prices were lowered. These stay so older code paths and orders keep working.
export async function sisterEligible() { return null; }
export const discountFor = () => 0;
