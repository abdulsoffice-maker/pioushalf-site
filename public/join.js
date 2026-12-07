const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const steps = { view: $("stepView"), email: $("stepEmail"), code: $("stepCode"), profile: $("stepProfile"), photos: $("stepPhotos") };
let email = "";
const next = (() => {
  const n = new URLSearchParams(location.search).get("next");
  return n && /^\/[A-Za-z0-9_\-\/.?=&%]*$/.test(n) && !n.startsWith("//") ? n : null;
})();

function show(name) {
  Object.entries(steps).forEach(([k, el]) => el.hidden = k !== name);
  $("logoutBtn").hidden = !["profile", "photos", "view"].includes(name);
  window.scrollTo(0, 0);
}
function say(id, msg, cls) { const el = $(id); el.textContent = msg || ""; el.className = "status " + (cls || ""); }

async function api(path, method, body) {
  const res = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}

$("emailForm").addEventListener("submit", async e => {
  e.preventDefault();
  email = e.target.email.value.trim().toLowerCase();
  say("emailStatus", "Sending your code…");
  const r = await api("/api/auth/request", "POST", { email });
  if (!r.ok) return say("emailStatus", r.data.error || "Something went wrong", "err");
  $("codeHint").textContent = `We sent a code to ${email}. It works for 10 minutes.`;
  say("emailStatus", "");
  show("code");
  $("codeForm").code.focus();
});

$("backEmail").addEventListener("click", () => show("email"));

$("codeForm").addEventListener("submit", async e => {
  e.preventDefault();
  say("codeStatus", "Checking…");
  const r = await api("/api/auth/verify", "POST", { email, code: e.target.code.value.trim() });
  if (!r.ok) return say("codeStatus", r.data.error || "Could not verify the code", "err");
  say("codeStatus", "");
  loadProfile(true);
});

const LEVEL_NAMES = { email: "Email", mobile: "Mobile", identity: "Identity", photo: "Photo", guardian: "Guardian", social: "Social profile" };

function renderTrust(d) {
  const badges = d.verification.filter(v => v.level !== "mobile" || v.status === "verified").map(v =>
    `<li class="${v.status === "verified" ? "on" : ""}">${LEVEL_NAMES[v.level]}${v.status === "verified" ? (v.level === "social" ? " linked" : " verified") : v.status === "pending" && (v.level === "identity" || v.level === "photo") ? " (under review)" : ""}</li>`).join("");
  const st = lv => (d.verification.find(v => v.level === lv) || {}).status;
  const up = (lv, label, hint, accept) => st(lv) === "verified" ? "" :
    `<form class="uploadForm" data-level="${lv}" novalidate><label>${label}<input type="file" name="file" accept="${accept}"></label>
      <p class="muted small">${hint}</p><button class="btn navybtn small" type="submit">${st(lv) === "pending" ? "Replace upload" : "Upload for review"}</button><p class="status" role="status"></p></form>`;
  $("trust").innerHTML = `<p><b>Trust score: ${d.trust_score} / 100</b></p><ul class="vbadges">${badges}</ul>
    <p class="muted small">Documents are seen only by our review team and deleted once checked.</p>
    ${st("mobile") === "verified" ? "" : d.sms ? `<form id="smsForm" novalidate><label>Mobile number<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX or +971…"></label>
      <p class="muted small">We send a 6-digit code by SMS. Only a scrambled fingerprint of your number is kept, never the number itself.</p>
      <button class="btn navybtn small" type="submit" id="smsSend">Send code</button>
      <label id="smsCodeRow" hidden>Code from SMS<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></label>
      <button class="btn gold small" type="button" id="smsCheck" hidden>Verify mobile</button><p class="status" id="smsStatus" role="status"></p></form>`
      : ""}
    ${up("identity", "Identity document", "Aadhaar, passport, driving licence or voter ID (JPG, PNG, WebP or PDF, up to 5 MB).", "image/jpeg,image/png,image/webp,application/pdf")}
    ${st("photo") === "verified" ? "" : st("photo") === "pending" ? `<p class="muted"><b>Photo check:</b> our team is reviewing the photos you uploaded.</p>` : d.photos && d.photos.ok ? `<div><p class="muted small">Photo check: we review the photos you already added. No separate selfie is needed.</p><button class="btn navybtn small" type="button" id="photoReview">Submit my photos for verification</button><p class="status" id="photoReviewStatus" role="status"></p></div>` : `<p class="muted small">Photo check: add 3 to 5 recent photos above (one full-length), then submit them for verification here.</p>`}
  `;
  const pr = $("photoReview");
  if (pr) pr.addEventListener("click", async () => { say("photoReviewStatus", "Sending…"); const r = await api("/api/verification/photos", "POST"); if (!r.ok) return say("photoReviewStatus", r.data.error || "Could not submit", "err"); say("photoReviewStatus", "Submitted. Our team will check your photos.", "ok"); setTimeout(loadProfile, 800); });
  const sf = $("smsForm");
  if (sf) {
    sf.addEventListener("submit", async e => {
      e.preventDefault(); say("smsStatus", "Sending…");
      const r = await api("/api/phone/start", "POST", { phone: sf.elements.phone.value });
      if (!r.ok) return say("smsStatus", r.data.error || "Could not send the code", "err");
      $("smsCodeRow").hidden = false; $("smsCheck").hidden = false; say("smsStatus", "Code sent. Please enter it below.", "ok");
    });
    $("smsCheck").addEventListener("click", async () => {
      say("smsStatus", "Checking…");
      const r = await api("/api/phone/check", "POST", { phone: sf.elements.phone.value, code: sf.elements.code.value });
      if (!r.ok) return say("smsStatus", r.data.error || "Could not verify", "err");
      say("smsStatus", "Mobile verified. Jazakallahu khairan.", "ok"); setTimeout(loadProfile, 700);
    });
  }
  document.querySelectorAll(".uploadForm").forEach(f => f.addEventListener("submit", async e => {
    e.preventDefault();
    const msg = f.querySelector(".status"), file = f.elements.file.files[0];
    if (!file) { msg.textContent = "Please choose a file"; msg.className = "status err"; return; }
    const fd = new FormData(); fd.append("level", f.dataset.level); fd.append("file", file);
    msg.textContent = "Uploading…"; msg.className = "status";
    let res, data = {};
    try { res = await fetch("/api/verification/upload", { method: "POST", body: fd }); data = await res.json(); } catch { res = { ok: false }; }
    if (res.ok) { msg.textContent = "Received. We will review it soon."; msg.className = "status ok"; setTimeout(loadProfile, 800); }
    else { msg.textContent = data.error || "Upload failed. Please try again."; msg.className = "status err"; }
  }));
}

let QS = null, answers = {}, locked = false, me = null;
async function loadQs() { if (!QS) QS = (await (await fetch("/api/questions")).json()); return QS; }

function drawQuestions() {
  const g = me.member.gender || $("profileForm").elements.gender.value;
  const root = $("qs"); root.innerHTML = "";
  const list = QS.questions.filter(q => !q.only || q.only === g).concat([{ id: "marital", q: "My marital status", o: QS.marital }]);
  for (const q of list) {
    const opts = q.o || (g === "sister" ? q.sister : q.brother) || [];
    const box = document.createElement("div"); box.className = "q"; box.dataset.id = q.id;
    box.innerHTML = `<label class="qlabel"><span></span><select class="qsel"></select></label>`;
    box.querySelector("span").textContent = q.q;
    const sel = box.querySelector("select"); sel.name = "q_" + q.id; const had = !!answers[q.id]; sel.disabled = locked && had; if (locked && !had) sel.classList.add("newq");
    sel.add(new Option(opts.length ? "Choose an answer" : "Choose brother or sister above first", ""));
    for (const o of opts) sel.add(new Option(o, o));
    if (answers[q.id] && !opts.includes(answers[q.id]) && q.id !== "marital") sel.add(new Option(answers[q.id], answers[q.id]));
    sel.value = answers[q.id] || "";
    sel.addEventListener("change", () => { if (sel.value) answers[q.id] = sel.value; else delete answers[q.id]; });
    root.appendChild(box);
  }
  $("lockRow").hidden = locked;
  $("newQNote").hidden = !(locked && list.some(q => !answers[q.id]));
}

let editing = false, viewNote = "";
async function loadProfile(fromLogin) {
  const r = await api("/api/me", "GET");
  if (!r.ok) return show("email");
  const d = r.data; me = d;
  if (fromLogin && d.is_admin && !next) { location.href = "/admin.html"; return; }
  if (next) { location.href = next; return; }
  const complete = !!(d.profile && d.profile.display_name && d.profile.answers_locked_at) && !d.profile_incomplete;
  const wantsView = new URLSearchParams(location.search).has("view");
  if (complete && (fromLogin || (!wantsView && location.hash !== "#trust" && !editing))) { location.href = "/dashboard.html"; return; }
  await loadQs();
  const f = $("profileForm");
  if (d.profile) for (const [k, v] of Object.entries(d.profile)) if (f.elements[k] && v != null) f.elements[k].value = v;
  if (d.member.gender) { f.elements.gender.value = d.member.gender; f.elements.gender.disabled = true; }
  try { const sl = d.profile && d.profile.social_links ? JSON.parse(d.profile.social_links) : {}; for (const k of ["instagram", "facebook", "linkedin"]) if (sl[k]) f.elements["social_" + k].value = sl[k]; } catch {}
  f.elements.gender.onchange = () => { drawQuestions(); $("workBox").hidden = f.elements.gender.value !== "brother"; };
  try { answers = d.profile && d.profile.answers ? JSON.parse(d.profile.answers) : answers; } catch {}
  locked = !!(d.profile && d.profile.answers_locked_at);
  drawQuestions(); $("workBox").hidden = (d.member.gender || f.elements.gender.value) !== "brother";
  if (locked) { const b = f.querySelector("button[type=submit]"); b.textContent = editing ? "Save changes" : "Save and continue to photos"; }
  renderTrust(d);
  $("photoPrivacy").value = (d.profile && d.profile.photo_privacy) || "guardian_approved";
  renderPhotos(d.photos);
  window.dispatchEvent(new Event("who:refresh"));
  const showTrust = location.hash === "#trust";
  if (complete && !editing) {
    renderView(d);
    if (showTrust) show("photos"); else show("view");
    checkExpired(d.photos);
  } else if (showTrust && complete) { show("photos"); checkExpired(d.photos); }
  else { show("profile"); if (locked) checkExpired(d.photos); }
}

function renderView(d) {
  const p = d.profile, A = (() => { try { return JSON.parse(p.answers || "{}"); } catch { return {}; } })();
  $("viewName").textContent = `${p.display_name}, ${p.age}`;
  const place = [p.city, p.state, p.country].filter(Boolean).join(", ");
  const rows = [["Lives in", place], ["Profession", p.profession], ["Education", p.education], ["Languages", p.languages], ["Father's family from", p.origin_father], ["Mother's family from", p.origin_mother], ["Marital status", A.marital], ["My way", A.sect], ["Five daily prayers", A.prayer], ["Glorious Qur'an", A.quran], ["Qur'an translation read", p.quran_translation], ["Looks up to", p.role_model], ["Music", A.music], ["Dress", A.dress], ["Working after marriage", A.work]].filter(x => x[1]);
  const long = (t, v) => v ? `<h3>${t}</h3><p>${esc(v)}</p>` : "";
  $("viewBody").innerHTML = `<ul class="rows">${rows.map(x => `<li><span>${esc(x[0])}</span><b>${esc(x[1])}</b></li>`).join("")}</ul>${long("About me", p.about)}${long("My interests", p.lifestyle_preferences)}${long("What I seek in a spouse", p.marriage_preferences)}<p class="muted">Trust score: <b>${Number(d.trust_score)} / 100</b></p>`;
  $("viewNote").hidden = !viewNote; $("viewNote").textContent = viewNote;
}
$("editBtn").addEventListener("click", () => { editing = true; viewNote = ""; loadProfile(); });
$("viewPhotos").addEventListener("click", () => { show("photos"); });

// ---- photos ----
const maxDate = new Date(); const minDate = new Date(); minDate.setMonth(minDate.getMonth() - 7);
const iso = d => d.toISOString().slice(0, 10);
function renderPhotos(p) {
  const f = $("photoForm"); f.elements.taken_month.max = iso(maxDate).slice(0, 7); f.elements.taken_month.min = iso(minDate).slice(0, 7);
  const grid = $("photoGrid"); grid.innerHTML = "";
  for (const ph of p.list) {
    const c = document.createElement("div"); c.className = "pcard" + (ph.expired ? " old" : "");
    c.innerHTML = `<img alt="Your ${ph.kind === "full" ? "full-length" : "face"} photo"><div><b></b><button type="button" class="btn ghost-dark small">Remove</button></div>`;
    c.querySelector("img").src = "/api/photo/" + me.member.id + "?p=" + ph.id;
    c.querySelector("b").textContent = (ph.kind === "full" ? "Full-length" : "Face") + (ph.expired ? " · older than 7 months" : " · " + ph.taken_on);
    c.querySelector("button").addEventListener("click", async () => { const res = await fetch("/api/photo?id=" + ph.id, { method: "DELETE" }); const x = await res.json(); me.photos = x; renderPhotos(x); });
    grid.appendChild(c);
  }
  const need = [];
  if (p.fresh < 3) need.push(`${3 - p.fresh} more recent photo${3 - p.fresh > 1 ? "s" : ""}`);
  if (!p.full) need.push("one full-length photo");
  $("photoCount").textContent = need.length ? `${p.fresh} of 3 to 5 recent photos added. Still needed: ${need.join(" and ")}.` : `${p.fresh} recent photos added. Your photos are complete. Jazakallahu khairan.`;
  $("photoCount").className = "status " + (need.length ? "" : "ok");
  $("photoForm").hidden = p.count >= 5;
  try { if (me.verification) renderTrust(me); } catch {}
}
function checkExpired(p) {
  const rule = " Please upload new recent photos: 3 to 5 in total, with at least one full-length.";
  if (p.expired > 0) $("expText").textContent = `${p.expired} of your photos ${p.expired > 1 ? "were" : "was"} taken more than 7 months ago and can no longer be shown to anyone.` + rule;
  else if (p.count > 0 && p.fresh < 3) $("expText").textContent = `You have ${p.fresh} recent photo${p.fresh === 1 ? "" : "s"}.` + rule;
  else if (p.count > 0 && !p.full) $("expText").textContent = "You still need one full-length photo." + rule;
  else return;
  $("expiredModal").hidden = false;
}
$("expGo").addEventListener("click", () => { $("expiredModal").hidden = true; show("photos"); });
$("backPage1").addEventListener("click", () => { editing = false; loadProfile(); });
$("photoPrivacy").addEventListener("change", async e => { await api("/api/profile", "PUT", { photo_privacy: e.target.value }); });
$("photoForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, file = f.elements.file.files[0];
  if (!file) return say("photoStatus", "Please choose a photo", "err");
  if (!$("monthRow").hidden && !f.elements.taken_month.value) return say("photoStatus", "Please choose the month and year", "err");
  say("photoStatus", "Uploading…");
  const fd = new FormData(); fd.append("file", file); fd.append("kind", f.elements.kind.value); if (f.elements.taken_month.value) fd.append("taken_month", f.elements.taken_month.value);
  const res = await fetch("/api/photo", { method: "POST", body: fd, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.needs_date) $("monthRow").hidden = false;
    return say("photoStatus", data.error || "Upload failed. Please try again.", "err");
  }
  f.reset(); $("monthRow").hidden = true; say("photoStatus", "Photo added.", "ok"); me.photos = data; renderPhotos(data);
});

$("profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target;
  const body = {}; for (const el of f.elements) if (el.name && el.type !== "checkbox") body[el.name] = el.value;
  if (f.elements.gender.disabled) body.gender = f.elements.gender.value;
  body.answers = answers;
  body.social = { instagram: body.social_instagram, facebook: body.social_facebook, linkedin: body.social_linkedin };
  delete body.social_instagram; delete body.social_facebook; delete body.social_linkedin;
  if (!locked && !$("lockOk").checked) return say("profileStatus", "Please tick the box to confirm your answers are true.", "err");
  say("profileStatus", "Saving…");
  const r = await api("/api/profile", "PUT", body);
  if (!r.ok) {
    say("profileStatus", r.data.error || "Could not save", "err");
    const bad = r.data.field && (f.elements[r.data.field] || document.querySelector('.q[data-id="' + r.data.field + '"]'));
    if (bad) (bad.focus ? bad : bad.querySelector("select")).focus();
    return;
  }
  say("profileStatus", "");
  const wasEdit = editing; editing = false;
  const names = { display_name: "name", dob: "date of birth", country: "country", education: "education", profession: "profession", origin_father: "father's origin", origin_mother: "mother's origin", employer: "company", employer_city: "company city", joined_on: "joining date", hr_ref: "HR reference" };
  viewNote = wasEdit ? "Saved." + (r.data.pending && r.data.pending.length ? " Your change to " + r.data.pending.map(x => names[x]).join(", ") + " is waiting for our team to approve it. Until then your earlier details stay." : "") : "";
  await loadProfile(); window.dispatchEvent(new Event("who:refresh"));
  if (!wasEdit) { show("photos"); checkExpired(me.photos); }
});

$("logoutBtn").addEventListener("click", async () => { await api("/api/auth/logout", "POST"); location.href = "/goodbye.html"; });

// Already signed in? Go straight to the profile.
loadProfile();
