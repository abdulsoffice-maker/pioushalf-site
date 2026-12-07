// GET /api/view?id=<member id> -> the fuller profile of one guardian-verified member, and records it in "recently viewed".
// Never emails, contact details, social links, photos or the private health answer.
import { json, getMember, TRUST_SQL, PAID_SQL } from "../_lib.js";
import { parseAnswers, compat } from "../_match.js";
import { loadMine, baseWhere } from "./browse.js";
import { isExpired } from "../_photos.js";

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const mine = await loadMine(env, me.id);
  if (!mine) return json({ error: "Please complete your profile first" }, 400);
  const id = Number(new URL(request.url).searchParams.get("id"));
  const { where, args } = baseWhere(me.gender === "brother" ? "sister" : "brother", me.id);
  const p = Number.isInteger(id) && await env.DB.prepare(
    `SELECT p.member_id AS id, p.display_name, p.age, p.city, p.state, p.country, p.profession, p.education, p.languages, p.about,
            p.lifestyle_preferences, p.marriage_preferences, p.photo_privacy, p.origin_father, p.origin_mother, p.quran_translation, p.role_model, p.health_notes, p.employer, p.employer_city, p.joined_on, p.family_values, p.marriage_goals, p.answers, m.last_seen_at, ${PAID_SQL} AS paid, ${TRUST_SQL} AS trust_score
     FROM profiles p JOIN members m ON m.id = p.member_id WHERE p.member_id = ? AND ${where.join(" AND ")}`).bind(id, ...args).first();
  if (!p) return json({ error: "Profile not found" }, 404);
  await env.DB.prepare(`INSERT INTO profile_views (member_id, target_id, viewed_at) VALUES (?1,?2,datetime('now')) ON CONFLICT(member_id, target_id) DO UPDATE SET viewed_at = datetime('now')`).bind(me.id, id).run();
  const a = parseAnswers(p.answers); const health = { health: a.health, disability: a.disability, notes: p.health_notes }; delete a.health; delete a.disability; delete p.health_notes; delete p.answers;
  const theirs = parseAnswers((await env.DB.prepare(`SELECT answers FROM profiles WHERE member_id = ?1`).bind(id).first()).answers);

  // Photos follow the same rule as /api/photo: only after both guardians approved an introduction, and only fresh, verified photos.
  const approved = await env.DB.prepare(
    `SELECT 1 AS ok FROM interests i WHERE i.status = 'approved' AND ((i.from_member_id = ?1 AND i.to_member_id = ?2) OR (i.from_member_id = ?2 AND i.to_member_id = ?1)) LIMIT 1`).bind(me.id, id).first();
  const pv = await env.DB.prepare(`SELECT 1 AS ok FROM verifications WHERE member_id = ?1 AND level = 'photo' AND status = 'verified'`).bind(id).first();
  let photos = [];
  if (approved && pv && p.photo_privacy === "guardian_approved") {
    const { results } = await env.DB.prepare(`SELECT id, kind, taken_on FROM photos WHERE member_id = ?1 ORDER BY id`).bind(id).all();
    photos = results.filter(x => !isExpired(x.taken_on)).map(x => ({ id: x.id, kind: x.kind }));
  }
  delete p.photo_privacy;
  // Health details are shared only once both guardians have approved an interaction.
  const healthOut = approved ? health : null;
  const st = await env.DB.prepare(
    `SELECT status FROM interests WHERE (from_member_id = ?1 AND to_member_id = ?2) OR (from_member_id = ?2 AND to_member_id = ?1) ORDER BY id DESC LIMIT 1`).bind(me.id, id).first();
  const wished = await env.DB.prepare(`SELECT 1 AS ok FROM wishlist WHERE member_id = ?1 AND target_id = ?2`).bind(me.id, id).first();
  return json({ profile: { ...p, answers: a, health: healthOut, compat: compat(mine.answers, theirs, mine, p), photos, interest_status: st ? st.status : null, wished: wished ? 1 : 0 } });
}
