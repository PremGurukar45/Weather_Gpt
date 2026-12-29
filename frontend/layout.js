/* Photo stays inside the hero; separate cards below it. */
(() => {
  const hero = document.querySelector("#view-dashboard .weather-hero");
  const stats = document.querySelector("#view-dashboard .stats-grid");
  if (!hero || !stats) return;

  const css = document.createElement("style");
  css.textContent = `
  #view-dashboard .weather-hero{border-radius:20px;overflow:hidden}
  .hourly,#view-dashboard .stats-grid,.lower>*{background:#111d36;border:1px solid #ffffff1c;border-radius:18px;color:#fff}
  .hourly{padding:16px;margin-top:16px}
  .hourly header{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .hourly ol{display:flex;overflow-x:auto;list-style:none;margin:12px 0 0;padding:0}
  .hourly li{flex:1 0 80px;display:grid;gap:6px;justify-items:center;border-left:1px solid #ffffff1c}
  .hourly li:first-child{border:0}
  .hourly li span:nth-child(2){font-size:26px}
  #view-dashboard .stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin-block:16px}
  #view-dashboard .stats-grid::before{content:"Weather Details";grid-column:1/-1;padding:16px 18px 0;font-weight:600}
  #view-dashboard .stats-grid>.card{background:none;border:0;border-radius:0;box-shadow:none}
  #view-dashboard .stats-grid>.card+.card{border-left:1px solid #ffffff1c}
  .lower{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px;margin-bottom:16px;align-items:stretch}
  .lower>*{margin:0;padding:18px;min-width:0}
  .lower #scores{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:12px}
  .lower .ring{display:grid;justify-items:center;text-align:center;gap:8px;background:none;border:0}
  .lower .ring i{width:76px;height:76px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:700;background:radial-gradient(#111d36 58%,transparent 60%),conic-gradient(var(--c) var(--v),#ffffff1f 0)}
  .lower .ring small{opacity:.75}
  @media(max-width:900px){.lower{grid-template-columns:minmax(0,1fr)}}
  @media(max-width:700px){#view-dashboard .stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#view-dashboard .stats-grid>.card:nth-child(odd){border-left:0}}`;
  document.head.append(css);

  const panel = document.createElement("section");
  panel.className = "hourly";
  panel.innerHTML = '<header><strong>Hourly Forecast</strong><button type="button" class="btn btn-sm">Show 24 hours</button></header><ol></ol>';
  hero.after(panel);

  const lower = document.createElement("div");
  lower.className = "lower";
  stats.after(lower);
  for (const id of ["scores", "alertsPreview"]) {
    const card = document.getElementById(id)?.closest(".card");
    if (card && card !== hero) lower.append(card);
  }

  const scores = document.getElementById("scores");
  if (scores) {
    const rings = () => scores.querySelectorAll(".api-card:not(.ring)").forEach((d) => {
      const m = d.textContent.match(/^(.*?): (\d+)\/10, (.*)$/);
      if (!m) return;
      const ring = document.createElement("i"), name = document.createElement("strong"), note = document.createElement("small");
      ring.textContent = `${m[2]}/10`;
      ring.style.setProperty("--v", `${m[2] * 10}%`);
      ring.style.setProperty("--c", m[2] >= 8 ? "#5ccf7f" : m[2] >= 5 ? "#f4b740" : "#f87171");
      name.textContent = m[1];
      note.textContent = m[3];
      d.classList.add("ring");
      d.replaceChildren(ring, name, note);
    });
    new MutationObserver(rings).observe(scores, { childList: true });
    rings();
  }

  const list = panel.querySelector("ol"), more = panel.querySelector("button");
  let hours = [], count = 6, latest = 0;
  const icon = (c, day) => c >= 95 ? "⛈️" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "🌨️" : c >= 51 ? "🌧️" : c >= 45 ? "🌫️" : c === 3 ? "☁️" : c === 2 ? "⛅" : day ? "☀️" : "🌙";
  function draw() {
    list.innerHTML = hours.slice(0, count).map((h) => `<li><span>${h.time}</span><span>${icon(h.code, h.day)}</span><span>${Math.round(settings.unit === "F" ? h.t * 9 / 5 + 32 : h.t)}°${settings.unit}</span></li>`).join("") || "<li>Hourly forecast not available</li>";
  }
  more.onclick = () => { count = count === 6 ? 24 : 6; more.textContent = count === 6 ? "Show 24 hours" : "Show 6 hours"; draw(); };
  async function load(city) {
    const id = ++latest;
    hours = [];
    draw();
    try {
      const name = encodeURIComponent(String(city).split(",")[0]);
      const place = (await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${name}`)).json()).results[0];
      const { hourly: h } = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&hourly=temperature_2m,weather_code,is_day&forecast_hours=24&timezone=auto`)).json();
      if (id !== latest) return;
      hours = h.time.map((time, i) => ({ time: time.slice(11, 16), t: h.temperature_2m[i], code: h.weather_code[i], day: h.is_day[i] }));
      draw();
    } catch { /* the message stays */ }
  }
  const render = renderCurrentWeather;
  renderCurrentWeather = function (data, ...rest) {
    render(data, ...rest);
    load(data.city || activeCity);
  };
  load(lastWeatherData?.city || activeCity);
})();
