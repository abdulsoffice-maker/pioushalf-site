// Compatibility between two members, 0 to 100. Built only from what both have declared in the locked questionnaire plus location.
// It is a guide for conversation, never a promise. Answers are compared by closeness on ordered questions and by the
// "who I would marry" choice on the question about one's way.
import { QUESTIONS } from "./_questions.js";
const ORDERED = ["prayer", "quran", "quran_arabic", "quran_trans", "knowledge", "earnings", "habits", "hygiene", "manners", "forgiveness", "social", "independent", "health"];
const WEIGHT = { quran_arabic: 1, quran_trans: 1, music: 2, prayer: 3, quran: 2, knowledge: 1, earnings: 3, habits: 3, hygiene: 1, manners: 2, forgiveness: 1, social: 1, independent: 1, health: 0, dowry: 3, work: 2 };
const SUNNI = ["Sunni, following a madhhab", "Sunni, following Qur'an and authentic Sunnah directly", "Sufi-leaning Sunni"];
const opt = id => QUESTIONS.find(q => q.id === id);

function wantsOk(pref, mySect, theirSect) {
  if (!pref || !theirSect) return 0.5;
  if (pref === "My own way only") return theirSect === mySect ? 1 : 0;
  if (pref === "Any Sunni way") return SUNNI.includes(theirSect) ? 1 : 0;
  if (pref === "Any Muslim who follows Qur'an and Sunnah") return SUNNI.includes(theirSect) || theirSect === "Just a Muslim, no label" ? 1 : 0.2;
  return 1;
}
export function parseAnswers(s) { try { return s ? JSON.parse(s) : {}; } catch { return {}; } }

export function compat(a, b, locA = {}, locB = {}) {
  let sum = 0, wsum = 0;
  for (const id of ORDERED) {
    const w = WEIGHT[id]; if (!w || !a[id] || !b[id]) continue;
    const q = opt(id), o = q.o || [...new Set([...(q.brother || []), ...(q.sister || [])])], i = o.indexOf(a[id]), j = o.indexOf(b[id]);
    if (i < 0 || j < 0) continue;
    sum += w * (1 - Math.abs(i - j) / Math.max(1, o.length - 1)); wsum += w;
  }
  if (a.music && b.music) { sum += 2 * (a.music === b.music ? 1 : 0.3); wsum += 2; }
  if (a.dowry && b.dowry) { const bad = x => x === "My family follows dowry customs"; sum += 3 * (bad(a.dowry) === bad(b.dowry) ? 1 : 0.3); wsum += 3; }
  if (a.work && b.work) { sum += 2 * (a.work === b.work ? 1 : 0.5); wsum += 2; }
  if (a.sect && b.sect) { sum += 6 * Math.min(wantsOk(a.spouse_sect, a.sect, b.sect), wantsOk(b.spouse_sect, b.sect, a.sect)); wsum += 6; }
  const same = (x, y) => x && y && String(x).trim().toLowerCase() === String(y).trim().toLowerCase();
  if (locA.country && locB.country) { sum += 2 * (same(locA.country, locB.country) ? 1 : 0); wsum += 2; }
  if (locA.state && locB.state) { sum += 1 * (same(locA.state, locB.state) ? 1 : 0); wsum += 1; }
  if (locA.city && locB.city) { sum += 1 * (same(locA.city, locB.city) ? 1 : 0); wsum += 1; }
  return wsum ? Math.round(100 * sum / wsum) : null;
}
