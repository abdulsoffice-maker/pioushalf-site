// GET /api/view?id=<member id> -> the fuller profile of one guardian-verified member, and records it in "recently viewed".
// Never emails, contact details, social links, photos or the private health answer.
import { json, getMember, TRUST_SQL } from "../_lib.js";
import { parseAnswers, compat } from "../_match.js";
import { loadMine, baseWhere } from "./browse.js";

export async function onRequestGet({ request, env }) {
  const me = await getMember(request, env);
  if (!me) return json({ error: "Not signed in" }, 401);
  const mine = await loadMine(env, me.id);
  if (!mine) return json({ error: "Please complete your profile first" }, 400);
  const id = Number(new URL(request.url).searchParams.get("id"));
  const { where, args } = baseWhere(me.gender === "brother" ? "sister" : "brother", me.id);
  const p = Number.isInteger(id) && await env.DB.prepare(
    `SELECT p.member_id AS id, p.display_name, p.age, p.city, p.state, p.country, p.profession, p.education, p.languages, p.about,
            p.lifestyle_preferences, p.marriage_preferences, p.family_values, p.marriage_goals, p.answers, ${TRUST_SQL} AS trust_score
     FROM profiles p JOIN members m ON m.id = p.member_id WHERE p.member_id = ? AND ${where.join(" AND ")}`).bind(id, ...args).first();
  if (!p) return json({ error: "Profile not found" }, 404);
  await env.DB.prepare(`INSERT INTO profile_views (member_id, target_id, viewed_at) VALUES (?1,?2,datetime('now')) ON CONFLICT(member_id, target_id) DO UPDATE SET viewed_at = datetime('now')`).bind(me.id, id).run();
  const a = parseAnswers(p.answers); delete a.health; delete p.answers;
  return json({ profile: { ...p, answers: a, compat: compat(mine.answers, parseAnswers((await env.DB.prepare(`SELECT answers FROM profiles WHERE member_id = ?1`).bind(id).first()).answers), mine, p) } });
}
