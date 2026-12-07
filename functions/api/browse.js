// GET /api/browse?...filters  -> opposite-gender, guardian-verified profiles, ranked by compatibility.
// Shows only profile basics. Never emails, contact details or photos.
import { json, getMember, TRUST_SQL, PAID_SQL, hasActiveMembership } from "../_lib.js";
import { freeWindow } from "../_plans.js";
import { compat, parseAnswers } from "../_match.js";

export const CARD_COLS = `p.member_id AS id, p.display_name, p.age, p.city, p.state, p.country, p.profession, p.education,
  p.religious_commitment, p.prayer_consistency, p.about, p.updated_at, p.answers, m.last_seen_at, ${PAID_SQL} AS paid, ${TRUST_SQL} AS trust_score`;

export function shape(r, mine, viewerId) {
  const a = parseAnswers(r.answers);
  const out = { ...r, compat: compat(mine.answers, a, mine, r), sect: a.sect || null, marital: a.marital || null };
  delete out.answers; return out;
}
export async function loadMine(env, id) {
  const p = await env.DB.prepare(`SELECT city, state, country, answers FROM profiles WHERE member_id = ?1`).bind(id).first();
  return p ? { ...p, answers: parseAnswers(p.answers) } : null;
}
export const baseWhere = (want, id) => ({
  where: [`m.gender = ?`, `m.status = 'active'`, `m.inactive_at IS NULL`, `p.member_id != ?`,
    `EXISTS (SELECT 1 FROM verifications gv WHERE gv.member_id = p.member_id AND gv.level = 'guardian' AND gv.status = 'verified')`],
  args: [want, id],
});

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  if (!me.gender) return json({ error: "Please complete your profile first" }, 400);
  const mine = await loadMine(env, me.id);
  if (!mine) return json({ error: "Please complete your profile first" }, 400);

  const u = new URL(request.url), q = k => (u.searchParams.get(k) || "").trim().slice(0, 60);
  const want = me.gender === "brother" ? "sister" : "brother";
  const { where, args } = baseWhere(want, me.id);

  const minAge = parseInt(q("min_age")), maxAge = parseInt(q("max_age"));
  if (minAge >= 18) { where.push(`p.age >= ?`); args.push(minAge); }
  if (maxAge >= 18) { where.push(`p.age <= ?`); args.push(maxAge); }
  // "Where": same city / state / country as me, or typed place names.
  const near = q("near");
  if (near === "city" && mine.city) { where.push(`LOWER(p.city) = LOWER(?)`); args.push(mine.city); }
  if (near === "state" && mine.state) { where.push(`LOWER(p.state) = LOWER(?)`); args.push(mine.state); }
  if (near === "country" && mine.country) { where.push(`LOWER(p.country) = LOWER(?)`); args.push(mine.country); }
  for (const [k, col] of [["city", "p.city"], ["state", "p.state"], ["country", "p.country"]]) if (q(k)) { where.push(`LOWER(${col}) = LOWER(?)`); args.push(q(k)); }
  if (q("profession")) { where.push(`LOWER(p.profession) LIKE ?`); args.push("%" + q("profession").toLowerCase().replace(/[%_]/g, "") + "%"); }
  if (q("education")) { where.push(`LOWER(p.education) LIKE ?`); args.push("%" + q("education").toLowerCase().replace(/[%_]/g, "") + "%"); }
  if (q("language")) { where.push(`LOWER(p.languages) LIKE ?`); args.push("%" + q("language").toLowerCase().replace(/[%_]/g, "") + "%"); }
  // Questionnaire dropdowns (exact answers).
  for (const key of ["marital", "sect", "prayer", "quran", "dress", "habits", "work", "dowry", "music"]) {
    const v = q(key); if (v) { where.push(`json_extract(p.answers, '$.${key}') = ?`); args.push(v); }
  }
  const minTrust = parseInt(q("min_trust")) || 0, minCompat = parseInt(q("min_compat")) || 0;
  const sort = q("sort") || "best";

  const unlimited = env.REQUIRE_MEMBERSHIP !== "1" || freeWindow(env).active || await hasActiveMembership(env, me.email);
  const pageSize = unlimited ? 20 : 10;
  const offset = unlimited ? Math.max(0, parseInt(u.searchParams.get("offset")) || 0) : 0;

  const { results } = await env.DB.prepare(
    `SELECT * FROM (
       SELECT ${CARD_COLS},
              (SELECT i.status FROM interests i WHERE (i.from_member_id = ? AND i.to_member_id = p.member_id)
                  OR (i.from_member_id = p.member_id AND i.to_member_id = ?) ORDER BY i.id DESC LIMIT 1) AS interest_status,
              EXISTS (SELECT 1 FROM wishlist w WHERE w.member_id = ? AND w.target_id = p.member_id) AS wished
       FROM profiles p JOIN members m ON m.id = p.member_id
       WHERE ${where.join(" AND ")}
     ) WHERE trust_score >= ? LIMIT 400`
  ).bind(me.id, me.id, me.id, ...args, minTrust).all();

  let list = results.map(r => shape(r, mine));
  if (minCompat) list = list.filter(r => (r.compat ?? 0) >= minCompat);
  list.sort(sort === "new" ? (a, b) => (b.updated_at || "").localeCompare(a.updated_at || "")
    : sort === "trust" ? (a, b) => b.trust_score - a.trust_score
    : (a, b) => (b.compat ?? -1) - (a.compat ?? -1) || b.trust_score - a.trust_score);
  const page = list.slice(offset, offset + pageSize);
  return json({ profiles: page, total: list.length, next_offset: unlimited && offset + pageSize < list.length ? offset + pageSize : null, limited: !unlimited && list.length > pageSize });
}
