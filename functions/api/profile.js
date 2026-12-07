// PUT /api/profile -> creates or updates the signed-in member's profile.
// Free-text fields are checked for phone numbers, emails, links and social handles before saving.
import { json, getMember, findContactInfo, audit } from "../_lib.js";
import { checkAnswers } from "../_questions.js";

const TEXT_LIMITS = {
  display_name: 40, city: 60, state: 60, country: 60, languages: 120, profession: 80, education: 120,
  marriage_goals: 600, islamic_learning: 400, family_values: 600, marriage_preferences: 600, lifestyle_preferences: 600, about: 800,
};
// More details. Those marked essential cannot change after the first save without admin approval.
const EXTRA_TEXT = { origin_father: 80, origin_mother: 80, quran_translation: 100, health_notes: 300, role_model: 100, employer: 100, employer_city: 60, hr_ref: 60 };
const BROTHER_ONLY = ["employer", "employer_city", "joined_on", "hr_ref"];
const ESSENTIAL_FIELDS = ["display_name", "dob", "country", "education", "profession", "origin_father", "origin_mother", "employer", "employer_city", "joined_on", "hr_ref"];
export const ageFrom = dob => { const d = new Date(dob + "T00:00:00Z"), n = new Date(); let a = n.getUTCFullYear() - d.getUTCFullYear(); if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--; return a; };
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + "T00:00:00Z"));
const PRAYER = ["Always on time", "Most of the time", "Working on it", "On time, every day", "Most days on time", "Still building the habit"];
const COMMITMENT = ["Practising", "Moderately practising", "Learning"];
const PHOTO = ["hidden", "guardian_approved"]; // the old "members" option was removed: photos are only ever shown after guardian approval

// A link "works" unless the site clearly says the page does not exist. Sites that block automated visits (login walls, 999, 429) cannot be judged, so they pass.
async function linkWorks(url) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(url, { method: "GET", redirect: "follow", signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; PiousHalfLinkCheck)" } });
    clearTimeout(t);
    return !(r.status === 404 || r.status === 410);
  } catch { return true; }
}

export async function onRequestPut({ request, env }) {
  const member = await getMember(request, env);
  if (!member) return json({ error: "Not signed in" }, 401);

  let b;
  try { b = await request.json(); } catch { return json({ error: "Invalid request" }, 400); }

  const old = (await env.DB.prepare(`SELECT * FROM profiles WHERE member_id = ?1`).bind(member.id).first()) || {};
  const out = {};
  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    const v = String(b[field] === undefined ? (old[field] ?? "") : b[field]).trim();
    if (v.length > max) return json({ error: `${field.replace(/_/g, " ")} is too long (maximum ${max} characters)`, field }, 422);
    const hit = findContactInfo(v);
    if (hit) {
      await env.DB.prepare(`INSERT INTO audit_log (actor, action, detail) VALUES (?1, 'contact_blocked', ?2)`)
        .bind(`member:${member.id}`, `profile field ${field}: ${hit}`).run();
      return json({ error: `Please remove ${hit}. Contact details can only be shared after both guardians approve.`, field }, 422);
    }
    out[field] = v || null;
  }
  if (!out.display_name || out.display_name.length < 2) return json({ error: "Please add a display name (first name or initials)", field: "display_name" }, 422);

  // Extra details, date of birth, and the brother-only work details.
  const isBrother = (member.gender || b.gender) === "brother";
  const vals = { ...out };
  for (const [field, max] of Object.entries(EXTRA_TEXT)) {
    if (BROTHER_ONLY.includes(field) && !isBrother) { vals[field] = null; continue; }
    const v = String(b[field] === undefined ? (old[field] ?? "") : b[field]).trim();
    if (v.length > max) return json({ error: `${field.replace(/_/g, " ")} is too long (maximum ${max} characters)`, field }, 422);
    const hit = field === "hr_ref" ? null : findContactInfo(v);
    if (hit) return json({ error: `Please remove ${hit}. Contact details can only be shared after both guardians approve.`, field }, 422);
    vals[field] = v || null;
  }
  const dobIn = String(b.dob === undefined ? (old.dob ?? "") : b.dob).trim();
  if (!isDate(dobIn)) return json({ error: "Please enter your date of birth exactly as on your ID", field: "dob" }, 422);
  const ageNew = ageFrom(dobIn);
  if (ageNew < 18 || ageNew > 80) return json({ error: "You must be between 18 and 80 years old", field: "dob" }, 422);
  vals.dob = dobIn;
  const joinedIn = isBrother ? String(b.joined_on === undefined ? (old.joined_on ?? "") : b.joined_on).trim() : "";
  if (joinedIn && (!isDate(joinedIn) || joinedIn > new Date().toISOString().slice(0, 10) || joinedIn < "1980-01-01")) return json({ error: "Please enter a valid joining date", field: "joined_on" }, 422);
  vals.joined_on = joinedIn || null;
  if (b.prayer_consistency === undefined) b.prayer_consistency = old.prayer_consistency;
  if (b.religious_commitment === undefined) b.religious_commitment = old.religious_commitment;
  if (b.photo_privacy === undefined) b.photo_privacy = old.photo_privacy;
  if (b.prayer_consistency && !PRAYER.includes(b.prayer_consistency)) return json({ error: "Choose a prayer option", field: "prayer_consistency" }, 422);
  if (b.religious_commitment && !COMMITMENT.includes(b.religious_commitment)) return json({ error: "Choose a commitment option", field: "religious_commitment" }, 422);
  const photo = (b.photo_privacy === "members" ? "guardian_approved" : b.photo_privacy) || "guardian_approved";
  if (!PHOTO.includes(photo)) return json({ error: "Choose a photo privacy option", field: "photo_privacy" }, 422);

  // Essential facts cannot be changed freely once saved: the change waits for admin approval. The first entry is saved directly.
  const pending = [];
  if (old.member_id) {
    for (const f of ESSENTIAL_FIELDS) {
      const ov = old[f] == null ? "" : String(old[f]), nw = vals[f] == null ? "" : String(vals[f]);
      if (ov && nw !== ov) {
        pending.push(f);
        await env.DB.prepare(`DELETE FROM profile_changes WHERE member_id = ?1 AND field = ?2 AND status = 'pending'`).bind(member.id, f).run();
        await env.DB.prepare(`INSERT INTO profile_changes (member_id, field, old_value, new_value) VALUES (?1,?2,?3,?4)`).bind(member.id, f, ov, nw).run();
        vals[f] = ov;
      }
    }
  }
  const ageIn = ageFrom(vals.dob);
  Object.assign(out, { display_name: vals.display_name, country: vals.country, education: vals.education, profession: vals.profession });

  // Optional social profile links. Kept private; the other family sees them only after both guardians unlock contact details in a Discussion Room.
  let socialJson = old.social_links || null;
  if (b.social !== undefined) {
    const hosts = { instagram: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9_.\-\/?=&%]+$/i, facebook: /^https:\/\/(www\.|m\.)?facebook\.com\/[A-Za-z0-9_.\-\/?=&%]+$/i, linkedin: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/[A-Za-z0-9_.\-\/?=&%]+$/i };
    const sl = {};
    for (const [k, re] of Object.entries(hosts)) {
      const v = String((b.social || {})[k] || "").trim();
      if (!v) continue;
      if (v.length > 200 || !re.test(v)) return json({ error: `Please paste the full ${k[0].toUpperCase() + k.slice(1)} profile link (starting with https://)`, field: "social_" + k }, 422);
      sl[k] = v;
      if (env.LINK_CHECK === "1" && !(old.social_links && old.social_links.includes(v)) && !(await linkWorks(v))) return json({ error: `The ${k[0].toUpperCase() + k.slice(1)} link does not open (page not found). Please check it and paste it again.`, field: "social_" + k }, 422);
    }
    socialJson = Object.keys(sl).length ? JSON.stringify(sl) : null;
  }

  // The character answers are self-declared and locked at the first save, so nobody can reshape them to suit a match.
  let out_prayer = null;
  let answersJson = old.answers || null, lockedAt = old.answers_locked_at || null;
  if (b.answers !== undefined) {
    const g = member.gender || b.gender;
    const chk = checkAnswers(b.answers, g);
    if (chk.error) return json({ error: chk.error, field: chk.field }, 422);
    // Answers already locked can never change. Questions added later (not yet answered) may be answered once.
    let prev = {}; try { prev = old.answers ? JSON.parse(old.answers) : {}; } catch {}
    if (lockedAt && Object.keys(prev).some(k => k in chk.clean && chk.clean[k] !== prev[k])) {
      await audit(env, `member:${member.id}`, "answers_change_refused", "locked answers");
      return json({ error: "Your answers are locked so every member can trust them. If one is wrong, write to peace@pioushalf.com and our team will review it.", field: "answers", locked: true }, 409);
    }
    const merged = { ...prev, ...chk.clean }; if (g === "sister") delete merged.dowry;
    const next = JSON.stringify(merged);
    if (!lockedAt) { answersJson = next; lockedAt = new Date().toISOString(); await audit(env, `member:${member.id}`, "answers_locked", "questionnaire saved"); }
    else if (next !== old.answers) { answersJson = next; await audit(env, `member:${member.id}`, "answers_added", "new questions answered"); }
    out_prayer = chk.clean.prayer;
  }

  // Gender is chosen once and then fixed, so Discussion Rooms can always pair a brother, a sister and a guardian.
  if (!member.gender) {
    if (!["brother", "sister"].includes(b.gender)) return json({ error: "Please choose brother or sister", field: "gender" }, 422);
    await env.DB.prepare(`UPDATE members SET gender = ?1 WHERE id = ?2`).bind(b.gender, member.id).run();
  }

  await env.DB.prepare(
    `INSERT INTO profiles (member_id, display_name, age, city, country, languages, profession, education, marriage_goals,
        religious_commitment, prayer_consistency, islamic_learning, family_values, marriage_preferences, lifestyle_preferences,
        about, photo_privacy, answers, answers_locked_at, social_links, state, updated_at)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,datetime('now'))
     ON CONFLICT(member_id) DO UPDATE SET display_name=?2, age=?3, city=?4, country=?5, languages=?6, profession=?7, education=?8,
        marriage_goals=?9, religious_commitment=?10, prayer_consistency=?11, islamic_learning=?12, family_values=?13,
        marriage_preferences=?14, lifestyle_preferences=?15, about=?16, photo_privacy=?17, answers=?18, answers_locked_at=?19, social_links=?20, state=?21, updated_at=datetime('now')`
  ).bind(
    member.id, out.display_name, ageIn, out.city, out.country, out.languages, out.profession, out.education, out.marriage_goals,
    b.religious_commitment || null, (out_prayer || b.prayer_consistency) || null, out.islamic_learning, out.family_values, out.marriage_preferences,
    out.lifestyle_preferences, out.about, photo, answersJson, lockedAt, socialJson, out.state
  ).run();

  await env.DB.prepare(
    `UPDATE profiles SET dob=?1, origin_father=?2, origin_mother=?3, quran_translation=?4, health_notes=?5, role_model=?6,
        employer=?7, employer_city=?8, joined_on=?9, hr_ref=?10 WHERE member_id=?11`
  ).bind(vals.dob, vals.origin_father, vals.origin_mother, vals.quran_translation, vals.health_notes, vals.role_model,
         vals.employer, vals.employer_city, vals.joined_on, vals.hr_ref, member.id).run();

  return json({ ok: true, pending });
}
