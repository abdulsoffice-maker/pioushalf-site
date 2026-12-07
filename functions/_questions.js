// The character questionnaire. One list, used by the server to validate and by the join page to draw the buttons.
// Answers are self-declared, locked after the first save, and later checked by guardians and in Discussion Rooms.
export const QUESTIONS = [
  { id: "prayer", q: "My five daily prayers", o: ["On time, every day", "Most days on time", "Still building the habit"] },
  { id: "quran", q: "My relationship with the Glorious Qur'an", o: ["Hafiz / Hafiza", "Memorised 10 or more juz", "Memorised short surahs and read with tajweed", "Read it with meaning, not memorised", "Still learning to read"] },
  { id: "quran_arabic", q: "How often I read the Glorious Qur'an in Arabic", o: ["Daily", "A few times a week", "Weekly", "Occasionally", "Rarely"] },
  { id: "quran_trans", q: "How often I read its translation", o: ["Daily", "A few times a week", "Weekly", "Occasionally", "Rarely", "I do not read a translation yet"] },
  { id: "knowledge", q: "How I seek Islamic knowledge", o: ["Study with a qualified teacher", "Attend classes regularly", "Learn from books and lectures", "Just beginning"] },
  { id: "sect", q: "My way", o: ["Sunni, following a madhhab", "Sunni, following Qur'an and authentic Sunnah directly", "Sufi-leaning Sunni", "Shia", "Ismaili / Bohra", "Ibadi", "Just a Muslim, no label", "Prefer to explain to my guardian"] },
  { id: "spouse_sect", q: "I would marry someone from", o: ["My own way only", "Any Sunni way", "Any Muslim who follows Qur'an and Sunnah", "Any Muslim, whatever their way"] },
  { id: "dress", q: "My dress and appearance", sister: ["Niqab", "Hijab at all times outside", "Hijab, still improving", "Still learning"], brother: ["Beard and Islamic dress", "Beard, modest dress", "Modest dress, no beard yet", "Still learning"] },
  { id: "earnings", q: "My income and dealings", brother: ["Strictly halal, no interest", "Mostly halal, avoiding interest", "Working to clean it up"], sister: ["Strictly halal, no interest", "Mostly halal, avoiding interest", "Working to clean it up", "I do not earn; my family's income is halal"] },
  { id: "music", q: "Music: I consider it", o: ["Haram", "Halal", "Doubtful, I am not sure"] },
  { id: "habits", q: "Smoking, vaping and intoxicants", o: ["Never", "Quit for over a year", "Use, and trying to quit", "Use regularly"] },
  { id: "hygiene", q: "Cleanliness and Sunnah hygiene", o: ["Always, I keep it as a habit", "Mostly", "I am improving"] },
  { id: "manners", q: "My humility and manners, even when angry", o: ["Humble and gentle with everyone, always", "Good, but I am working on my temper and pride", "I am still improving"] },
  { id: "forgiveness", q: "When someone wrongs me", o: ["I forgive quickly and let it go", "I forgive, but I need time", "I find it hard to forgive"] },
  { id: "social", q: "Charity and voluntary service", o: ["I give sadaqah regularly and volunteer every week", "I give regularly and volunteer sometimes", "Occasionally", "Not yet, but I am willing"] },
  { id: "health", q: "Health: chronic or serious illness, and allergies", o: ["No chronic or serious illness, and no allergies", "Allergies only", "A chronic condition, well managed", "A serious condition: my guardian and I will share the details when the time is right"] },
  { id: "disability", q: "Any disability", o: ["None", "A physical disability", "A hearing or speech disability", "A visual disability", "Another disability: I will explain to my guardian"] },
  { id: "work", q: "Working after marriage", sister: ["I wish to keep working", "Only from home or part-time", "I prefer to stay at home", "Open to discuss together"], brother: ["I am happy for my wife to work", "Only from home or part-time", "I prefer she stays at home", "Open to discuss together"] },
  { id: "independent", q: "Managing a home and family on my own", o: ["Yes, fully independent", "Yes, with some help from family", "I would need family support"] },
  { id: "dowry", only: "brother", q: "Dowry and demands, before or after marriage", o: ["None in any form, before or after marriage", "I will never demand it", "My family follows dowry customs"] },
];
// Wording used before; answers saved with it stay valid.
export const LEGACY = { dress: ["Learning"] };
export const MARITAL = ["Never married", "Divorced", "Widowed"];
export const optionsFor = (q, gender) => q.o || (gender === "sister" ? q.sister : q.brother) || [...q.sister, ...q.brother];

// Returns { clean } or { error, field }.
export function checkAnswers(a, gender) {
  const clean = {};
  if (!a || typeof a !== "object") return { error: "Please answer every question", field: "answers" };
  for (const q of QUESTIONS) {
    if (q.only && q.only !== gender) continue;
    if (!optionsFor(q, gender).includes(a[q.id]) && !(LEGACY[q.id] || []).includes(a[q.id])) return { error: "Please answer: " + q.q, field: q.id };
    clean[q.id] = a[q.id];
  }
  if (!MARITAL.includes(a.marital)) return { error: "Please choose your marital status", field: "marital" };
  clean.marital = a.marital;
  return { clean };
}
