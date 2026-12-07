// Small helpers shared by the dashboard and guardian pages.
// esc() must wrap every piece of member-written text that goes into innerHTML.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(path, method = "GET", body) {
  const res = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}

function say(id, msg, cls) { const el = $(id); if (el) { el.textContent = msg || ""; el.className = "status " + (cls || ""); } }

const STATUS_LABEL = {
  awaiting_sender_guardian: "Waiting for your guardian",
  awaiting_recipient_guardian: "Waiting for their guardian",
  awaiting_recipient: "Waiting for their reply",
  approved: "Approved. Your Discussion Room is ready.",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

function goSignIn() {
  location.href = "/join.html?next=" + encodeURIComponent(location.pathname + location.search);
}

async function signOut() { await api("/api/auth/logout", "POST"); location.href = "/goodbye.html"; }

// Paid-member mark and "how active" text, shared by cards and profile pages.
function paidMark(p) { return p && Number(p.paid) ? '<img class="paidmark" src="/logo.svg" width="20" height="20" alt="PiousHalf member" title="PiousHalf member"> ' : ""; }
function activeText(ts) {
  if (!ts) return { text: "New here", on: false };
  const mins = (Date.now() - Date.parse(String(ts).replace(" ", "T") + "Z")) / 60000;
  if (!(mins >= -5)) return { text: "", on: false };
  if (mins < 5) return { text: "Online now", on: true };
  if (mins < 60) return { text: "Active " + Math.round(mins) + " minutes ago", on: false };
  if (mins < 1440) return { text: "Active today", on: false };
  if (mins < 10080) return { text: "Active this week", on: false };
  if (mins < 43200) return { text: "Active this month", on: false };
  return { text: "Active a while ago", on: false };
}
function activePill(p) { const a = activeText(p && p.last_seen_at); return a.text ? `<span class="pill ${a.on ? "online" : ""}">${a.on ? "&#9679; " : ""}${esc(a.text)}</span>` : ""; }
