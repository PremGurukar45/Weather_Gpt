(() => {
const el = (id) => document.getElementById(id);
const box = document.createElement("div"); box.className = "features";
box.innerHTML = `
<section class="card"><h3>Should I go?</h3><p id="fxSource">Loading hourly forecast…</p>
 <form id="planForm" class="chat-form"><input id="planInput" aria-label="Your plan" placeholder="bike to college at 8 am tomorrow" required><button class="btn btn-primary">Check plan</button></form>
 <p id="planOut" class="fx-answer" role="status"></p><button type="button" class="btn" id="savePlan" hidden>Watch this plan</button></section>
<section class="card"><h3>What changed for you?</h3><p>Plans you watch are rechecked when you open the site.</p><div id="changes" class="alerts-grid"></div></section>
<section class="card"><h3>Was our advice right?</h3><p>After a watched plan's time, tell us what happened. We count the misses too.</p><p id="trust" class="fx-answer" role="status"></p></section>
<section class="card"><h3>Daily-life scores</h3><p>For the next daytime hour, out of 10</p><div id="scores" class="api-grid"></div></section>
<section class="card"><h3>Heat, rain and air</h3><div id="safety" class="alerts-grid"></div></section>
<section class="card"><h3>Ask by voice</h3><p>Ask about rain, temperature or wind. You can also type.</p>
 <form id="voiceForm" class="chat-form"><select id="lang" aria-label="Language"><option value="en-IN">English</option><option value="hi-IN">हिन्दी</option><option value="mr-IN">मराठी</option></select><input id="voiceInput" aria-label="Your question" placeholder="Aaj baarish hogi kya?"><button type="button" class="btn" id="mic">Speak</button><button class="btn btn-primary">Ask</button></form>
 <p id="voiceOut" class="fx-answer" role="status"></p></section>
<section class="card"><h3>Weather time machine</h3><p>Pure fiction, not a forecast.</p><div class="chat-form"><input type="date" id="future" value="2050-06-15" aria-label="Future date"><button type="button" class="btn" id="travel">Imagine that sky</button></div><p id="futureOut" class="fx-answer"></p></section>`;
document.querySelector("#view-dashboard .stats-grid").after(box);
const hero = document.querySelector(".weather-hero");
const motion = document.createElement("button"); motion.type = "button"; motion.className = "btn btn-sm"; motion.textContent = "Pause motion";
motion.onclick = () => { const off = hero.classList.toggle("still"); motion.textContent = off ? "Play motion" : "Pause motion"; };
hero.querySelector(".hero-actions").append(motion);

let data = null, ticket = 0, draft = null, shown = "";
const f = () => typeof settings !== "undefined" && settings.unit === "F";
const deg = (c) => (f() ? `${Math.round(c * 9 / 5 + 32)}°F` : `${Math.round(c)}°C`);
const KEY = "weathergpt_plans_v1";
const RESULTS = "weathergpt_results_v1";
const readResults = () => { try { const v = JSON.parse(localStorage.getItem(RESULTS)); return Array.isArray(v) ? v : []; } catch { return []; } };
function showTrust() {
  const v = readResults().slice(-10), n = v.filter(Boolean).length;
  el("trust").textContent = v.length ? `${n} of your last ${v.length} suggestions worked for you.` : "No answers yet.";
}
function feedback(p) {
  const d = document.createElement("div"); d.className = "alert-card";
  d.textContent = `${p.text} (${clock(p.when)}). We said: ${p.score >= 8 ? "go" : p.score >= 5 ? "take care" : "better not"}. Did weather cause a problem? `;
  [["Yes, it did", true], ["No problem", false], ["I didn't go", null]].forEach(([label, problem]) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-sm"; b.textContent = label;
    b.onclick = () => {
      if (problem !== null) {
        const right = p.score >= 8 ? !problem : problem;
        try { localStorage.setItem(RESULTS, JSON.stringify([...readResults(), right].slice(-50))); } catch { el("trust").textContent = "This browser couldn't save your answer."; return; }
      }
      writePlans(readPlans().filter((x) => x.id !== p.id)); showChanges();
    };
    d.append(b);
  });
  return d;
}
const seen = new Map(); // score from the previous visit
const readPlans = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : []; } catch { return []; } };
const writePlans = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } };
function showChanges() {
  const list = el("changes"); list.textContent = ""; showTrust();
  if (!data) return;
  const now = nowIndex(), all = readPlans();
  const rows = all.filter((p) => p.place === data.place).map((p) => {
    if (p.finished || p.when < data.h.time[now].slice(0, 13)) return feedback(p);
    const i = data.h.time.indexOf(p.when), r = i < 0 ? null : judge(at(i), p.kind);
    let msg = "no forecast right now.";
    if (r) {
      if (!seen.has(p.id)) seen.set(p.id, p.score);
      const before = seen.get(p.id);
      msg = r.score === before ? (r.score >= 8 ? "still fine." : `still needs care: ${r.bad.join(", ")}.`) : r.score > before ? `improved${r.score >= 8 ? ", you can go" : ""}.` : `now riskier: ${r.bad.join(", ")}.`;
      if (r.score < 8) { for (let k = i - 1; k >= Math.max(now, i - 3); k--) if (judge(at(k), p.kind)?.score >= 8) { msg += ` A better hour is ${clock(data.h.time[k])}.`; break; } }
      p.score = r.score;
    }
    const d = document.createElement("div"), b = document.createElement("button");
    d.className = "alert-card"; d.textContent = `${p.text} (${clock(p.when)}): ${msg} `;
    b.type = "button"; b.className = "btn btn-sm"; b.textContent = "Remove";
    b.onclick = () => { writePlans(readPlans().filter((x) => x.id !== p.id)); showChanges(); };
    d.append(b);
    if (window.SAMPLE) {
      const t = document.createElement("button"); t.type = "button"; t.className = "btn btn-sm"; t.textContent = "Demo: mark as finished";
      t.onclick = () => { writePlans(readPlans().map((x) => x.id === p.id ? { ...x, finished: true } : x)); showChanges(); };
      d.append(t);
    }
    return d;
  });
  writePlans(all);
  if (rows.length) list.append(...rows); else list.textContent = "No plans watched for this city. Check a plan, then select Watch this plan.";
}
const json = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const has = (...v) => v.every((x) => typeof x === "number");
const at = (i) => ({ time: data.h.time[i], t: data.h.temperature_2m[i], rain: data.h.precipitation_probability[i], mm: data.h.precipitation[i], wind: data.h.wind_speed_10m[i], hum: data.h.relative_humidity_2m[i], code: data.h.weather_code[i] });
const nowIndex = () => { const n = new Date(Date.now() + data.offset * 1000).toISOString().slice(0, 13); return data.h.time.findIndex((x) => x.slice(0, 13) >= n); };
const clock = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)} at ${s.slice(11, 16)}`;

function sample() {
  const time = [...Array(72)].map((_, i) => new Date(Date.UTC(2026, 11, 26, i)).toISOString().slice(0, 16));
  const fill = (f) => time.map((_, i) => f(i % 24));
  return { place: "Sample data, not real weather", offset: 19800, aqi: 90, h: { time, temperature_2m: fill((x) => x > 9 && x < 18 ? 28 : 18), precipitation_probability: fill((x) => x > 15 && x < 19 ? 60 : 5), precipitation: fill(() => 0), wind_speed_10m: fill(() => 9), relative_humidity_2m: fill(() => 50), weather_code: fill((x) => x > 15 && x < 19 ? 61 : 2) } };
}

async function load(wanted) {
  const city = (typeof wanted === "string" && wanted.trim()) || (typeof activeCity !== "undefined" ? activeCity : el("cityName").textContent.trim()), mine = ++ticket;
  shown = city;
  data = null; draft = null; el("savePlan").hidden = true;
  ["planOut", "voiceOut", "scores", "safety", "changes"].forEach((i) => (el(i).textContent = ""));
  el("fxSource").textContent = "Loading hourly forecast…";
  try {
    let next;
    if (window.SAMPLE) next = sample();
    else {
      const g = (await json(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`)).results?.[0];
      if (!g) throw new Error("city not found");
      const q = `latitude=${g.latitude}&longitude=${g.longitude}&timezone=auto`;
      const [w, a] = await Promise.all([
        json(`https://api.open-meteo.com/v1/forecast?${q}&forecast_days=3&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,relative_humidity_2m,weather_code`),
        json(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=us_aqi`).catch(() => null)]);
      next = { place: [g.name, g.admin1, g.country].filter(Boolean).join(", "), offset: w.utc_offset_seconds, h: w.hourly, aqi: a?.current?.us_aqi };
    }
    if (mine !== ticket) return;
    data = next;
    if (nowIndex() < 0) throw new Error("forecast is out of date");
    el("fxSource").textContent = `${data.place}. Hourly data: ${window.SAMPLE ? "demo" : "Open-Meteo"}`;
    render();
    showChanges();
  } catch (e) {
    if (mine !== ticket) return;
    data = null; el("fxSource").textContent = `Hourly forecast unavailable (${e.message}). Search the city again to retry.`;
  }
}

// null means unknown; never treat it as zero
function judge(h, kind) {
  if (!has(h.t, h.rain, h.wind, h.code)) return null;
  const bad = [];
  if (h.code >= 95) return { score: 0, bad: ["thunderstorm"] };
  if (h.rain >= 40) bad.push(`${h.rain}% rain chance`);
  if (h.t >= 36) bad.push(`heat of ${deg(h.t)}`);
  if (h.wind >= (kind === "spray" ? 15 : 30)) bad.push(`wind ${Math.round(h.wind)} km/h`);
  if (kind === "dry" && h.hum >= 75) bad.push("humid air");
  if (kind === "bike" && [45, 48].includes(h.code)) bad.push("fog");
  return { score: Math.max(0, 10 - bad.length * 3 - (h.rain >= 70 ? 4 : 0)), bad };
}

function render() {
  let i = nowIndex();
  const day = data.h.time.findIndex((x, k) => k >= i && +x.slice(11, 13) >= 7 && +x.slice(11, 13) <= 18);
  el("scores").replaceChildren(...[["Drying clothes", "dry"], ["Two-wheeler", "bike"], ["Outdoor exercise", "run"], ["Crop spraying", "spray"]].map(([name, kind]) => {
    const r = day < 0 ? null : judge(at(day), kind), d = document.createElement("div"); d.className = "api-card";
    d.textContent = `${name}: ${r ? `${r.score}/10, ${r.bad.join(", ") || "looks fine"} (${clock(data.h.time[day])})` : "not available"}`; return d; }));
  const next = [...Array(24)].map((_, k) => at(i + k)).filter((h) => h.time);
  const max = (k) => { const v = next.map((h) => h[k]).filter((x) => has(x)); return v.length ? Math.max(...v) : null; };
  const t = max("t"), mm = next.every((h) => has(h.mm)) ? next.reduce((s, h) => s + h.mm, 0) : null;
  const notes = [
    t === null ? "Heat: not available." : t >= 40 ? `Heat: up to ${deg(t)}. Avoid the sun from 12 to 4 and drink water.` : `Heat: peak ${deg(t)} in the next 24 hours.`,
    mm === null ? "Rain: not available." : mm >= 50 ? `Rain: about ${Math.round(mm)} mm expected. Low roads may flood; check official warnings.` : `Rain: about ${Math.round(mm)} mm in the next 24 hours.`,
    !has(data.aqi) ? "Air: not available." : `Air quality index (US) ${data.aqi}: ${data.aqi <= 50 ? "good" : data.aqi <= 100 ? "moderate" : data.aqi <= 150 ? "sensitive people should take care" : "limit outdoor activity"}.`];
  el("safety").replaceChildren(...notes.map((n) => { const d = document.createElement("div"); d.className = "alert-card"; d.textContent = n; return d; }));
  const c = at(i).code;
  hero.dataset.sky = !has(c) ? "" : c >= 51 && !(c >= 71 && c <= 77) && c !== 85 && c !== 86 ? "rain" : c >= 2 ? "cloud" : "clear";
}

el("planForm").onsubmit = (e) => {
  e.preventDefault(); const out = el("planOut");
  draft = null; el("savePlan").hidden = true;
  if (!data) return (out.textContent = "The forecast isn't ready yet.");
  const q = el("planInput").value.toLowerCase();
  const m = q.match(/\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b/) || q.match(/\b(\d{1,2}):(\d\d)\b/);
  if (!m) return (out.textContent = "Add a time, such as 8 am or 18:00.");
  let hr = +m[1];
  if (m[3]) { if (hr < 1 || hr > 12) return (out.textContent = "That time isn't valid."); hr = (hr % 12) + (m[3] === "p" ? 12 : 0); }
  if (hr > 23 || +(m[2] || 0) > 59) return (out.textContent = "That time isn't valid.");
  const now = nowIndex(), today = data.h.time[now].slice(0, 10);
  let i = data.h.time.findIndex((x, k) => k >= now && +x.slice(11, 13) === hr && (!/tomorrow/.test(q) || x.slice(0, 10) > today));
  const kind = /bike|scooter|ride/.test(q) ? "bike" : /spray|crop/.test(q) ? "spray" : /cloth|laundry|dry/.test(q) ? "dry" : "run";
  if (/today|tonight/.test(q) && i >= 0 && data.h.time[i].slice(0, 10) > today) return (out.textContent = "That time has already passed today.");
  const r = i < 0 ? null : judge(at(i), kind);
  if (!r) return (out.textContent = "No forecast is available for that time.");
  const verdict = r.score >= 8 ? "Yes, go" : r.score >= 5 ? "Wait or take care" : "No, better not";
  out.textContent = `${verdict}. ${clock(data.h.time[i])}: ${r.bad.join(", ") || "no rain, heat or wind concern found"}.`;
  draft = { id: Date.now(), text: el("planInput").value.trim(), place: data.place, when: data.h.time[i], kind, score: r.score };
  el("savePlan").hidden = false;
};

function answer() {
  const out = el("voiceOut"), q = el("voiceInput").value.toLowerCase(), lang = el("lang").value.slice(0, 2);
  if (!data) return (out.textContent = "The forecast isn't ready yet.");
  const h = at(nowIndex());
  const topic = /rain|baa?rish|paus|बारिश|पाऊस/.test(q) ? "rain" : /temp|hot|cold|garmi|तापमान|गर्मी/.test(q) ? "t" : /wind|hawa|vara|हवा|वारा/.test(q) ? "wind" : null;
  if (!topic) return (out.textContent = "I can answer about rain, temperature or wind.");
  if (/tomorrow|उद्या|udya/.test(q) || /\bkal\b|कल/.test(q)) return (out.textContent = "I only answer about current conditions here. Use the planner for tomorrow.");
  const ahead = [...Array(12)].map((_, k) => at(nowIndex() + k).rain).filter((x) => has(x));
  const v = topic === "rain" ? (ahead.length ? Math.max(...ahead) : null) : h[topic];
  if (!has(v)) return (out.textContent = "That information isn't available.");
  const n = Math.round(topic === "t" && f() ? v * 9 / 5 + 32 : v), say = {
    en: { rain: `Highest rain chance in the next 12 hours is ${n} percent.`, t: `It is about ${n} degrees Celsius now.`, wind: `Wind is about ${n} kilometres per hour.` },
    hi: { rain: `अगले 12 घंटों में बारिश की अधिकतम संभावना ${n} प्रतिशत है।`, t: `अभी तापमान लगभग ${n} डिग्री सेल्सियस है।`, wind: `हवा की गति लगभग ${n} किलोमीटर प्रति घंटा है।` },
    mr: { rain: `पुढील 12 तासांत पावसाची कमाल शक्यता ${n} टक्के आहे.`, t: `सध्या तापमान सुमारे ${n} अंश सेल्सिअस आहे.`, wind: `वाऱ्याचा वेग ताशी सुमारे ${n} किलोमीटर आहे.` } };
  out.textContent = f() ? say[lang][topic].replace("Celsius", "Fahrenheit").replace("सेल्सियस", "फ़ारेनहाइट").replace("सेल्सिअस", "फॅरेनहाइट") : say[lang][topic];
  if (window.speechSynthesis) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(out.textContent); u.lang = el("lang").value; speechSynthesis.speak(u); }
}
el("savePlan").onclick = () => {
  if (!draft) return;
  const ok = writePlans([...readPlans().filter((p) => p.place !== draft.place || p.when !== draft.when || p.kind !== draft.kind), draft]);
  el("savePlan").hidden = ok;
  if (ok) showChanges(); else el("planOut").textContent = "This browser couldn't save the plan.";
};
el("voiceForm").onsubmit = (e) => { e.preventDefault(); answer(); };
el("mic").onclick = () => {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition, out = el("voiceOut");
  if (!R) return (out.textContent = "Voice input isn't supported in this browser. Type your question.");
  const r = new R(); r.lang = el("lang").value;
  r.onresult = (e) => { el("voiceInput").value = e.results[0][0].transcript; answer(); };
  r.onerror = () => (out.textContent = "Couldn't hear you. Check microphone permission or type.");
  try { r.start(); out.textContent = "Listening…"; } catch { out.textContent = "Voice input couldn't start."; }
};
el("travel").onclick = () => {
  const d = el("future").value, skies = ["a violet evening with slow silver rain", "a bright morning with clouds shaped like islands", "a warm orange dusk and a cool breeze", "a misty dawn with two faint rainbows"];
  el("futureOut").textContent = d ? `Imagined sky for ${d}: ${skies[[...d].reduce((s, c) => s + c.charCodeAt(0), 0) % 4]}.` : "Pick a date.";
};
new MutationObserver(() => { const c = el("cityName").textContent.trim(); if (c.toLowerCase() !== shown.toLowerCase() || !data) load(c); }).observe(el("cityName"), { childList: true });
el("searchForm").addEventListener("submit", () => load(el("cityInput").value));
el("refreshTelemetryBtn").addEventListener("click", () => load(shown));
const redraw = () => { if (data) { render(); showChanges(); el("voiceOut").textContent = ""; } };
document.querySelectorAll(".unit-btn").forEach((b) => b.addEventListener("click", redraw));
el("settingsForm").addEventListener("submit", redraw);
load();
})();
