// Gentle guidance for signed-in members: a daily Qur'an or Sahih Hadith reminder about holding fast to Islam as one Ummah,
// and (on the dashboard) the community WhatsApp learning channels for the member's own group.
// The reminders are a curated list. Each links to the full text on quran.com or sunnah.com.
(function () {
  const ITEMS = [
    { t: "And hold firmly to the rope of Allah all together and do not become divided.", r: "Qur'an 3:103 (Sahih International)", u: "https://legacy.quran.com/3/103" },
    { t: "O you who have believed, fear Allah as He should be feared and do not die except as Muslims [in submission to Him].", r: "Qur'an 3:102 (Sahih International)", u: "https://legacy.quran.com/3/102" },
    { t: "Indeed, those who have divided their religion and become sects, you, [O Muhammad], are not [associated] with them in anything.", r: "Qur'an 6:159 (Sahih International)", u: "https://legacy.quran.com/6/159" },
    { t: "And do not be like those who became divided and differed after the clear proofs had come to them. And those will have a great punishment.", r: "Qur'an 3:105 (Sahih International)", u: "https://legacy.quran.com/3/105" },
    { t: "Of those who have divided their religion and become sects, every faction rejoicing in what it has.", r: "Qur'an 30:32 (Sahih International)", u: "https://legacy.quran.com/30/32" },
    { t: "Whoever introduces into this affair of ours something that is not part of it will have it rejected.", r: "Sahih al-Bukhari 2697, Sahih Muslim 1718 (meaning)", u: "https://sunnah.com/bukhari:2697" },
    { t: "The believers, in their mutual mercy, love and compassion, are like one body: when one part suffers, the whole body shares the sleeplessness and fever.", r: "Sahih al-Bukhari 6011, Sahih Muslim 2586 (meaning)", u: "https://sunnah.com/bukhari:6011" },
  ];
  const CHANNELS = {
    sister: [
      { n: "Sisters, Urdu (channel 1)", u: "https://chat.whatsapp.com/IH8wvwYcC6s3vcPhNOTg85" },
      { n: "Sisters, Urdu (channel 2)", u: "https://chat.whatsapp.com/BIUMjN2cBw7Ec4hsHS7tgp" },
      { n: "Sisters, English", u: "https://chat.whatsapp.com/CUQZB4eSM2c0DRMejpVMG6" },
    ],
    brother: [{ n: "Brothers", u: "https://chat.whatsapp.com/Bts5U9J21AS1YE8VFA9Sb5" }],
  };
  const main = document.querySelector("main");
  if (!main) return;
  function run() { if (document.querySelector(".guide")) return;
  fetch("/api/me", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(d => {
    if (!d || !d.member || document.querySelector(".guide")) return;
  let i = Math.floor(Date.now() / 86400000) % ITEMS.length;
  const box = document.createElement("section");
  box.className = "guide"; box.setAttribute("aria-label", "Reminder from the Qur'an and Sunnah");
  box.innerHTML = `<p class="gtag">One Ummah, one way: the Qur'an and the authentic Sunnah</p><blockquote class="gq"></blockquote><p class="gref"></p>
    <p class="gnav"><button type="button" class="btn ghost-dark small" id="gPrev">Previous</button> <button type="button" class="btn ghost-dark small" id="gNext">Next reminder</button></p>`;
  const draw = () => {
    box.querySelector(".gq").textContent = "“" + ITEMS[i].t + "”";
    const ref = box.querySelector(".gref"); ref.textContent = ""; const a = document.createElement("a");
    a.href = ITEMS[i].u; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = ITEMS[i].r + ", read in full"; ref.appendChild(a);
  };
  box.querySelector("#gPrev").onclick = () => { i = (i + ITEMS.length - 1) % ITEMS.length; draw(); };
  box.querySelector("#gNext").onclick = () => { i = (i + 1) % ITEMS.length; draw(); };
  draw();
  main.insertBefore(box, main.firstChild);

    if (!main.classList.contains("dash")) return;
    const list = CHANNELS[d.member.gender];
    if (!list) return;
    const p = document.createElement("section");
    p.className = "panel wide guide-wa"; p.setAttribute("aria-labelledby", "waTitle");
    p.innerHTML = `<h2 id="waTitle">Learn the deen with us</h2><p class="muted">Join our free WhatsApp channels for daily reminders from the Qur'an and Sahih Hadith. They are for learning and are not a place for introductions.</p><p class="wa"></p>`;
    for (const c of list) { const a = document.createElement("a"); a.className = "btn gold small"; a.href = c.u; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Join: " + c.n; p.querySelector(".wa").appendChild(a); p.querySelector(".wa").appendChild(document.createTextNode(" ")); }
    const anchor = document.getElementById("checklist");
    anchor ? anchor.after(p) : main.appendChild(p);

  }).catch(() => {});
  }
  run(); window.addEventListener("who:refresh", run);
})();
