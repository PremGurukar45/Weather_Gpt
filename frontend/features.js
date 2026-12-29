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
<section class="card"><h3>Ask by voice</h3><p>Ask about weather, rain, temperature, humidity, wind, air quality, UV, sunrise and more. You can also type.</p>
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
        json(`https://api.open-meteo.com/v1/forecast?${q}&forecast_days=3&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,relative_humidity_2m,weather_code,apparent_temperature,surface_pressure,visibility,uv_index&daily=sunrise,sunset`),
        json(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=us_aqi`).catch(() => null)]);
      next = { place: [g.name, g.admin1, g.country].filter(Boolean).join(", "), offset: w.utc_offset_seconds, h: w.hourly, d: w.daily, aqi: a?.current?.us_aqi };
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
  const L = (en, hi, mr) => ({ en, hi, mr })[lang];
  const topic = [
    ["out", /outing|go(ing)? out|outside|picnic|trip|travel|ghum|bahar|baher|firay|घूम|बाहर|पिकनिक|फिरा|बाहेर|सहल/], ["feels", /feels?\b|महसूस|जाणव/], ["sunrise", /sunrise|सूर्योदय|सनराइज/], ["sunset", /sunset|सूर्यास्त|सनसेट/],
    ["uv", /\buv\b|ultraviolet|यूवी|यूव्ही|अतिनील/], ["hum", /humid|nami\b|नमी|आर्द्रता|दमट|ह्यूमिडिटी/],
    ["aqi", /air quality|\baqi\b|pollution|प्रदूषण|गुणवत्ता/], ["pressure", /pressure|दबाव|दाब|प्रेशर/],
    ["vis", /visibility|दृश्यता|दृश्यमानता|विजिबिलिटी/],
    ["rain", /rain|umbrella|baa?rish|barsaat|paus|pavsa|बारिश|बरसात|छाता|पाऊस|पावस|छत्री/],
    ["wind", /wind|hawa(?!man)|vara|हवा(?!मान)|वारा|वाऱ/],
    ["t", /temp|hot|cold|warm|garmi|thand|तापमान|गर्मी|गरमी|गरम|ठंड|थंड|उकाड/],
    ["sky", /weather|forecast|sky|cloud|mausam|havaman|मौसम|हवामान|बादल|ढग/]
  ].find(([, re]) => re.test(q))?.[0];
  const say = (text) => {
    out.textContent = text;
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text), all = speechSynthesis.getVoices(), find = (c) => all.find((x) => x.lang.toLowerCase().startsWith(c));
    const voice = find(lang) || (lang === "mr" && find("hi"));
    u.lang = voice ? voice.lang : el("lang").value; if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  };
  if (!topic) return say(L("Ask me about weather, rain, temperature, feels like, humidity, wind, air quality, UV, pressure, visibility, sunrise or sunset.", "मौसम, बारिश, तापमान, नमी, हवा, वायु गुणवत्ता, यूवी, दबाव, दृश्यता, सूर्योदय या सूर्यास्त के बारे में पूछें।", "हवामान, पाऊस, तापमान, आर्द्रता, वारा, हवेची गुणवत्ता, यूव्ही, दाब, दृश्यमानता, सूर्योदय किंवा सूर्यास्त याबद्दल विचारा."));
  const none = L("That information isn't available.", "यह जानकारी उपलब्ध नहीं है।", "ही माहिती उपलब्ध नाही.");
  const sky = (c) => !has(c) ? "" : c >= 95 ? L("thunderstorm", "आंधी-तूफान", "वादळी पाऊस") : (c >= 71 && c <= 77) || c === 85 || c === 86 ? L("snow", "बर्फबारी", "बर्फवृष्टी") : c >= 61 ? L("rain", "बारिश", "पाऊस") : c >= 51 ? L("drizzle", "बूंदाबांदी", "रिमझिम पाऊस") : c >= 45 ? L("fog", "कोहरा", "धुके") : c === 3 ? L("cloudy", "बादल", "ढगाळ वातावरण") : c === 2 ? L("partly cloudy", "आंशिक बादल", "अंशतः ढगाळ") : L("clear sky", "साफ आसमान", "निरभ्र आकाश");
  const temp = (c) => `${Math.round(f() ? c * 9 / 5 + 32 : c)} ${f() ? L("degrees Fahrenheit", "डिग्री फ़ारेनहाइट", "अंश फॅरेनहाइट") : L("degrees Celsius", "डिग्री सेल्सियस", "अंश सेल्सिअस")}`;
  const i = nowIndex(), H = data.h;
  const tomorrow = /tomorrow|उद्या|udya|\bkal\b|(^|\s)कल(\s|$)/.test(q);
  if (topic === "out") {
    const date = new Date(Date.parse(H.time[i].slice(0, 10)) + (tomorrow ? 864e5 : 0)).toISOString().slice(0, 10);
    const hours = H.time.map((time, k) => k).filter((k) => k >= i && H.time[k].startsWith(date) && +H.time[k].slice(11, 13) >= 7 && +H.time[k].slice(11, 13) <= 18).map(at);
    if (!hours.length) return say(L("Today's daytime is over. Ask about tomorrow.", "आज का दिन खत्म हो गया है। कल के बारे में पूछें।", "आजचा दिवस संपला आहे. उद्याबद्दल विचारा."));
    const rated = hours.map((h) => judge(h, "run"));
    if (rated.some((r) => !r)) return say(none);
    const good = hours.filter((h, k) => rated[k].score >= 8), max = (key) => Math.round(Math.max(...hours.map((h) => h[key])));
    const storm = hours.some((h) => h.code >= 95);
    const best = good.length ? good[0].time.slice(11, 16) : "";
    const verdict = good.length === hours.length ? L("Yes, you can go.", "हाँ, आप जा सकते हैं।", "हो, तुम्ही जाऊ शकता.")
      : good.length ? L(`You can go, but be careful. A good time starts at ${best}.`, `जा सकते हैं, पर सावधानी रखें। अच्छा समय ${best} बजे से है।`, `जाऊ शकता, पण काळजी घ्या. चांगली वेळ ${best} वाजल्यापासून आहे.`)
      : L("Better not go.", "बाहर न जाना बेहतर है।", "बाहेर न जाणे चांगले.");
    const warn = storm ? L(" Thunderstorm is expected.", " आंधी-तूफान की संभावना है।", " वादळाची शक्यता आहे.") : "";
    return say(`${verdict}${warn} ${L(`Rain chance up to ${max("rain")} percent, temperature up to ${temp(max("t"))}, wind up to ${max("wind")} kilometres per hour.`, `बारिश की संभावना ${max("rain")} प्रतिशत तक, तापमान ${temp(max("t"))} तक, हवा ${max("wind")} किलोमीटर प्रति घंटा तक।`, `पावसाची शक्यता ${max("rain")} टक्क्यांपर्यंत, तापमान ${temp(max("t"))} पर्यंत, वारा ताशी ${max("wind")} किलोमीटरपर्यंत.`)}`);
  }
  if (tomorrow && !["sunrise", "sunset"].includes(topic)) {
    if (!["rain", "wind", "t", "sky"].includes(topic)) return say(L("For tomorrow I can tell weather, rain, temperature, wind, sunrise and sunset.", "कल के लिए मैं मौसम, बारिश, तापमान, हवा, सूर्योदय और सूर्यास्त बता सकता हूँ।", "उद्यासाठी मी हवामान, पाऊस, तापमान, वारा, सूर्योदय आणि सूर्यास्त सांगू शकतो."));
    const day = new Date(Date.parse(H.time[i].slice(0, 10)) + 864e5).toISOString().slice(0, 10);
    const pick = (key) => H[key].filter((x, k) => H.time[k].startsWith(day) && has(x));
    const t = pick("temperature_2m"), r = pick("precipitation_probability"), w = pick("wind_speed_10m"), noon = H.weather_code[H.time.indexOf(`${day}T12:00`)];
    if (!t.length || !r.length || !w.length) return say(none);
    return say(L(`Tomorrow: ${sky(noon)}, ${temp(Math.min(...t))} to ${temp(Math.max(...t))}, rain chance ${Math.max(...r)} percent, wind up to ${Math.round(Math.max(...w))} kilometres per hour.`, `कल: ${sky(noon)}, तापमान ${temp(Math.min(...t))} से ${temp(Math.max(...t))}, बारिश की संभावना ${Math.max(...r)} प्रतिशत, हवा ${Math.round(Math.max(...w))} किलोमीटर प्रति घंटा तक।`, `उद्या: ${sky(noon)}, तापमान ${temp(Math.min(...t))} ते ${temp(Math.max(...t))}, पावसाची शक्यता ${Math.max(...r)} टक्के, वारा ताशी ${Math.round(Math.max(...w))} किलोमीटरपर्यंत.`));
  }
  if (topic === "sunrise" || topic === "sunset") {
    const time = data.d?.[topic]?.[tomorrow ? 1 : 0]?.slice(11, 16);
    if (!time) return say(none);
    return say(topic === "sunrise" ? L(`Sunrise is at ${time}.`, `सूर्योदय ${time} बजे है।`, `सूर्योदय ${time} वाजता आहे.`) : L(`Sunset is at ${time}.`, `सूर्यास्त ${time} बजे है।`, `सूर्यास्त ${time} वाजता आहे.`));
  }
  const ahead = H.precipitation_probability.slice(i, i + 12).filter((x) => has(x));
  const v = { t: H.temperature_2m[i], sky: H.temperature_2m[i], feels: H.apparent_temperature?.[i], hum: H.relative_humidity_2m[i], wind: H.wind_speed_10m[i], rain: ahead.length ? Math.max(...ahead) : null, uv: H.uv_index?.[i], pressure: H.surface_pressure?.[i], vis: H.visibility?.[i], aqi: data.aqi }[topic];
  if (!has(v)) return say(none);
  const n = Math.round(v), km = Math.round(v / 1000);
  say({
    t: () => L(`It is about ${temp(v)} now.`, `अभी तापमान लगभग ${temp(v)} है।`, `सध्या तापमान सुमारे ${temp(v)} आहे.`),
    sky: () => L(`Right now: ${sky(H.weather_code[i])}, ${temp(v)}.`, `अभी: ${sky(H.weather_code[i])}, ${temp(v)}।`, `सध्या: ${sky(H.weather_code[i])}, ${temp(v)}.`),
    feels: () => L(`It feels like ${temp(v)}.`, `${temp(v)} जैसा महसूस हो रहा है।`, `${temp(v)} असल्यासारखे जाणवत आहे.`),
    hum: () => L(`Humidity is ${n} percent.`, `नमी ${n} प्रतिशत है।`, `आर्द्रता ${n} टक्के आहे.`),
    wind: () => L(`Wind is about ${n} kilometres per hour.`, `हवा की गति लगभग ${n} किलोमीटर प्रति घंटा है।`, `वाऱ्याचा वेग ताशी सुमारे ${n} किलोमीटर आहे.`),
    rain: () => L(`Highest rain chance in the next 12 hours is ${n} percent.`, `अगले 12 घंटों में बारिश की अधिकतम संभावना ${n} प्रतिशत है।`, `पुढील 12 तासांत पावसाची कमाल शक्यता ${n} टक्के आहे.`),
    uv: () => L(`UV index is ${n}.`, `यूवी इंडेक्स ${n} है।`, `यूव्ही निर्देशांक ${n} आहे.`),
    pressure: () => L(`Air pressure is ${n} hectopascals.`, `वायु दबाव ${n} हेक्टोपास्कल है।`, `हवेचा दाब ${n} हेक्टोपास्कल आहे.`),
    vis: () => L(`Visibility is about ${km} kilometres.`, `दृश्यता लगभग ${km} किलोमीटर है।`, `दृश्यमानता सुमारे ${km} किलोमीटर आहे.`),
    aqi: () => L(`Air quality index is ${n}.`, `वायु गुणवत्ता सूचकांक ${n} है।`, `हवा गुणवत्ता निर्देशांक ${n} आहे.`)
  }[topic]());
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
