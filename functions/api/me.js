// GET /api/me -> the signed-in member, their profile, verification levels and trust score.
import { checkAnswers } from "../_questions.js";
import { photoSummary } from "../_photos.js";
import { smsEnabled } from "../_sms.js";
import { json, getMember, trustScore, LEVELS, TRUST_POINTS, SOCIAL_POINTS, isAdmin } from "../_lib.js";

export async function onRequestGet({ request, env }) {
  const member = await getMember(request, env);
  if (!member) return json({ error: "Not signed in" }, 401);

  const profile = await env.DB.prepare(`SELECT * FROM profiles WHERE member_id = ?1`).bind(member.id).first();
  const { results } = await env.DB.prepare(`SELECT level, status FROM verifications WHERE member_id = ?1`).bind(member.id).all();
  const byLevel = Object.fromEntries(results.map(r => [r.level, r.status]));

  const { results: guardians } = await env.DB.prepare(
    `SELECT id, name, email, relationship, status, invited_at FROM guardians WHERE member_id = ?1 AND status != 'removed' ORDER BY id`
  ).bind(member.id).all();

  const mem = await env.DB.prepare(
    `SELECT o.plan, o.membership_end FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE c.email = ?1 AND o.status = 'paid' AND o.membership_end >= date('now') ORDER BY o.membership_end DESC LIMIT 1`
  ).bind(String(member.email).toLowerCase()).first();

  const w = await env.DB.prepare(`SELECT COUNT(*) AS c FROM guardians WHERE LOWER(email) = LOWER(?1) AND status != 'removed'`).bind(member.email).first();
  let ans = {}; try { ans = profile && profile.answers ? JSON.parse(profile.answers) : {}; } catch {}
  const incomplete = !!profile && (!profile.dob || !!checkAnswers(ans, member.gender || undefined).error || !ans.marital);

  return json({
    profile_incomplete: incomplete,
    membership: mem ? { active: true, plan: mem.plan, ends: mem.membership_end } : { active: false },
    guardians,
    wards_count: (w && w.c) || 0,
    is_admin: isAdmin(member, env),
    member: { id: member.id, email: member.email, gender: member.gender, role: member.role },
    profile: profile || null,
    photos: await photoSummary(env, member.id),
    verification: LEVELS.map(level => ({ level, status: byLevel[level] || "not_started", points: TRUST_POINTS[level] }))
      .concat([{ level: "social", status: profile && profile.social_links ? "verified" : "not_started", points: SOCIAL_POINTS }]),
    trust_score: trustScore(results, !!(profile && profile.social_links)),
    sms: smsEnabled(env),
  });
}
