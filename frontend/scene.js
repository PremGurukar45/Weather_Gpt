/* Hero photo: one full-width, hand-approved picture per city and time of day, with soft weather effects.
   On localhost, "Choose photo" lets you approve pictures. Never shows an unapproved search result. */
(() => {
  const hero = document.querySelector(".weather-hero");
  if (!hero) return;

  // Approved photos ship here: "city|period": { url, page, credit, focus }
  const PHOTOS = {};

  // Landmark per city. A list is [morning, day, evening, night].
  const PLACES = {
    mumbai: ["Taj Mahal Palace Hotel", "Gateway of India", "Gateway of India", "Marine Drive Mumbai"],
    pune: ["Sinhagad Fort", "Sinhagad", "Sinhagad", "Pune skyline"],
    nagpur: "Deekshabhoomi", chandrapur: "Tadoba", jaipur: ["Hawa Mahal", "Hawa Mahal", "Amber Fort", "Hawa Mahal"],
    delhi: "India Gate", "new delhi": "India Gate", agra: "Taj Mahal", srinagar: "Dal Lake", bengaluru: "Vidhana Soudha",
    hyderabad: "Charminar", kolkata: "Victoria Memorial Kolkata", chennai: "Marina Beach", ahmedabad: "Sabarmati Riverfront",
    udaipur: "Lake Pichola", varanasi: "Dashashwamedh Ghat", amritsar: "Golden Temple Amritsar", mysuru: "Mysore Palace",
    jodhpur: "Mehrangarh", jaisalmer: "Jaisalmer Fort", lucknow: "Bara Imambara", bhopal: "Taj-ul-Masajid",
    guwahati: "Kamakhya Temple", madurai: "Meenakshi Temple", visakhapatnam: "RK Beach Visakhapatnam", nashik: "Trimbakeshwar",
    paris: "Eiffel Tower", london: ["Tower Bridge", "Big Ben", "Tower Bridge", "Tower Bridge"], "new york": "Manhattan skyline",
    tokyo: "Tokyo Tower", dubai: "Burj Khalifa", singapore: "Marina Bay Sands", rome: "Colosseum",
    sydney: "Sydney Opera House", "san francisco": "Golden Gate Bridge", "cape town": "Table Mountain"
  };
  const PERIODS = ["morning", "day", "evening", "night"];
  const periodFor = (hour) => hour >= 5 && hour < 10 ? 0 : hour >= 10 && hour < 16 ? 1 : hour >= 16 && hour < 19 ? 2 : 3;
  const skyFor = (c) => c >= 95 ? "storm" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "snow" : c >= 80 || c >= 61 ? "rain"
    : c >= 51 ? "drizzle" : c >= 45 ? "fog" : c >= 2 ? "cloudy" : "clear";

  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const STORE = "wgptPhotos";
  const picks = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  const all = () => ({ ...PHOTOS, ...(local ? picks() : {}) });

  const css = document.createElement("style");
  css.textContent = `
  .weather-hero{position:relative;overflow:hidden;isolation:isolate;color:#fff;text-shadow:0 1px 8px #000b}
  .weather-hero>:not(.scene){position:relative;z-index:1}
  .scene,.scene *{position:absolute;pointer-events:none}
  .scene{inset:0;z-index:0;background:linear-gradient(#245a8f,#6f9fc7)}
  .scene img{inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .8s}
  .scene .shade{inset:0;background:linear-gradient(90deg,#07102299,transparent 50%),linear-gradient(0deg,#07102288,transparent 40%)}
  .scene .fx{inset:0;overflow:hidden}
  .scene a{right:10px;bottom:4px;pointer-events:auto;font-size:11px;color:#fffc}
  .scene[data-period="3"]{background:linear-gradient(#060c1c,#1d2d50)}
  .scene[data-sky=cloudy],.scene[data-sky=fog]{background:linear-gradient(#4d5d6e,#98a6b3)}
  .scene[data-sky=rain],.scene[data-sky=drizzle],.scene[data-sky=storm]{background:linear-gradient(#202b39,#566575)}
  .scene[data-sky=rain] img,.scene[data-sky=storm] img{filter:brightness(.8) saturate(.8)}
  .scene .drop{top:-8%;width:1px;height:16px;background:linear-gradient(transparent,#dcebffaa);animation:drop linear infinite}
  .scene .flake{top:-5%;width:4px;height:4px;border-radius:50%;background:#fffc;animation:drop linear infinite}
  .scene[data-sky=fog] .fx{background:linear-gradient(#dde4ea22,#dde4ea88)}
  .scene[data-sky=storm] .shade{animation:bolt 9s infinite}
  @keyframes drop{to{transform:translate(-20px,120vh)}}
  @keyframes bolt{0%,92%,94%,100%{filter:none}93%{background-color:#dfe8ff44}}
  .weather-hero.still .scene *{animation:none}
  .weather-hero.still .scene .drop,.weather-hero.still .scene .flake{display:none}
  @media(prefers-reduced-motion:reduce){.scene *{animation:none!important}.scene .drop,.scene .flake{display:none}}
  html body #view-dashboard .weather-hero{min-height:clamp(340px,34vw,480px)!important}
  @media(max-width:700px){html body #view-dashboard .weather-hero{padding:14px!important;min-height:380px!important}}
  .picker{position:fixed;inset:4%;z-index:999;overflow:auto;background:#0d1730;color:#fff;border-radius:16px;padding:18px;box-shadow:0 0 0 100vmax #000a}
  .picker .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin-top:12px}
  .picker figure{margin:0}.picker img{width:100%;aspect-ratio:21/9;object-fit:cover;border-radius:10px}
  .picker textarea{width:100%;height:90px}`;
  document.head.append(css);

  const scene = document.createElement("div");
  scene.className = "scene";
  scene.innerHTML = '<img alt=""><div class="shade"></div><div class="fx"></div><a target="_blank" rel="noopener" hidden></a>';
  hero.prepend(scene);
  const [img, , fx, credit] = scene.children;
  let current = null, latest = 0;
  const json = async (url) => (await fetch(url)).json();

  function paint() {
    const { key, period } = current;
    const saved = all();
    const pick = saved[`${key}|${period}`] || saved[`${key}|1`] || PERIODS.map((_, i) => saved[`${key}|${i}`]).find(Boolean);
    img.style.opacity = 0;
    credit.hidden = true;
    if (!pick) { img.removeAttribute("src"); return; }
    img.onload = () => { img.style.opacity = 1; };
    img.onerror = () => { img.style.opacity = 0; credit.hidden = true; };
    img.style.objectPosition = `center ${pick.focus || "center"}`;
    img.src = pick.url;
    credit.href = pick.page;
    credit.textContent = pick.credit;
    credit.hidden = false;
  }

  function effects(sky) {
    fx.innerHTML = "";
    const count = { drizzle: 25, rain: 55, storm: 70, snow: 45 }[sky] || 0;
    for (let i = 0; i < count; i++) {
      const el = document.createElement("i");
      el.className = sky === "snow" ? "flake" : "drop";
      el.style.left = `${Math.random() * 105}%`;
      const time = sky === "snow" ? 6 + Math.random() * 5 : (sky === "drizzle" ? 1.6 : 0.8) + Math.random() * 0.5;
      el.style.animationDuration = `${time}s`;
      el.style.animationDelay = `${-Math.random() * time}s`;
      fx.append(el);
    }
  }

  async function show(city) {
    const id = ++latest;
    const name = String(city || "").split(",")[0].trim();
    const key = name.toLowerCase();
    current = null;
    img.style.opacity = 0;
    credit.hidden = true;
    try {
      const place = (await json(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(name)}`)).results[0];
      const now = (await json(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=weather_code&timezone=auto`)).current;
      if (id !== latest) return;
      const period = periodFor(Number(now.time.slice(11, 13))); // the city's own clock
      current = { key, name, period, place };
      scene.dataset.period = period;
      scene.dataset.sky = skyFor(now.weather_code);
      effects(scene.dataset.sky);
      paint();
    } catch { /* the plain sky stays and the weather card keeps working */ }
  }

  async function search(words) {
    const q = encodeURIComponent(`${words} filetype:bitmap`);
    const data = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=50&gsrsearch=${q}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1920`);
    const skip = /people|crowd|tourist|pilgrim|vendor|traffic|parking|interior|\bmap\b|painting|drawing|\b1[89]\d\d\b/i;
    return Object.values(data.query?.pages || {}).map((p) => ({ name: p.title, ...p.imageinfo[0] }))
      .filter((f) => f.width >= 1600 && f.width / f.height >= 1.4 && !skip.test(`${f.name} ${f.extmetadata?.Categories?.value}`));
  }

  function choose() {
    if (!current) return;
    const { key, name, period } = current;
    const entry = PLACES[key];
    const landmark = Array.isArray(entry) ? entry[period] : entry || `${name} landscape`;
    const box = document.createElement("div");
    box.className = "picker";
    box.innerHTML = `<strong></strong> <input> <button class="btn btn-sm" data-a="go">Search</button>
      <label> Keep <select data-a="focus"><option value="center">middle</option><option value="top">top</option><option value="bottom">bottom</option></select></label>
      <button class="btn btn-sm" data-a="copy">Show my picks</button> <button class="btn btn-sm" data-a="close">Close</button>
      <p>Pick a photo with no people and the whole landmark visible. The preview shows the crop.</p><div class="grid"></div>`;
    box.querySelector("strong").textContent = `${name} · ${PERIODS[period]}`;
    const input = box.querySelector("input"), grid = box.querySelector(".grid"), focus = box.querySelector("select");
    input.value = landmark + (period === 3 ? " night" : period === 2 ? " sunset" : "");
    async function run() {
      grid.textContent = "Searching…";
      let files = [];
      try { files = await search(input.value); } catch { /* message below */ }
      grid.textContent = files.length ? "" : "No photos found. Change the words and search again.";
      for (const f of files) {
        const fig = document.createElement("figure"), pic = document.createElement("img"), use = document.createElement("button");
        pic.src = f.thumburl; pic.loading = "lazy"; pic.style.objectPosition = `center ${focus.value}`;
        use.className = "btn btn-sm"; use.textContent = "Use this";
        use.onclick = () => {
          const meta = f.extmetadata || {};
          const author = String(meta.Artist?.value || "Wikimedia Commons").replace(/<[^>]*>/g, "").trim();
          const saved = picks();
          saved[`${key}|${period}`] = { url: f.thumburl, page: f.descriptionurl, focus: focus.value,
            credit: `Photo: ${author}, ${meta.LicenseShortName?.value || "see source"}` };
          localStorage.setItem(STORE, JSON.stringify(saved));
          box.remove();
          paint();
        };
        fig.append(pic, use);
        grid.append(fig);
      }
    }
    focus.onchange = () => grid.querySelectorAll("img").forEach((p) => { p.style.objectPosition = `center ${focus.value}`; });
    box.querySelector('[data-a="go"]').onclick = run;
    box.querySelector('[data-a="close"]').onclick = () => box.remove();
    box.querySelector('[data-a="copy"]').onclick = () => {
      const area = document.createElement("textarea");
      area.value = JSON.stringify(picks());
      grid.before(area);
      area.select();
    };
    document.body.append(box);
    run();
  }

  if (local) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm";
    button.textContent = "Choose photo";
    button.onclick = choose;
    (hero.querySelector(".hero-actions") || hero).append(button);
  }

  const render = renderCurrentWeather;
  renderCurrentWeather = function (data, ...rest) {
    render(data, ...rest);
    show(data.city || activeCity);
  };
  if (lastWeatherData) show(lastWeatherData.city || activeCity);
})();
