/* ==========================================================
   WEATHERGPT v2 — VANILLA JS CONTROLLER
   Preserves all FastAPI Fetch integrations. Zero fake data.
========================================================== */

const STORAGE_KEY = "weathergpt_settings_v2";
const CHAT_STORAGE_KEY = "weathergpt_chat_history_v1";

const IS_LOCAL = /^$|^(localhost$|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);

const DEFAULT_SETTINGS = {
    baseUrl: IS_LOCAL ? `http://${location.hostname || "127.0.0.1"}:8000` : "https://weathergpt-backend-pkcy.onrender.com",
    defaultCity: "Nagpur",
    unit: "C",
    darkMode: true,
    sidebarCollapsed: false
};

const VIEW_TITLES = {
    dashboard: "Dashboard",
    forecast: "Weather Forecast",
    alerts: "Weather Alerts",
    chat: "WeatherGPT Chat",
    locations: "Saved Locations",
    settings: "Settings"
};

let settings = loadSettings();
// A live page must never use a saved local address.
if (!IS_LOCAL && /localhost|127\.0\.0\.1/.test(settings.baseUrl)) settings.baseUrl = DEFAULT_SETTINGS.baseUrl;
let activeCity = settings.defaultCity;
let forecastDays = 7;
let lastWeatherData = null;
let lastForecastPayload = null;
let savedLocations = [];
let locationWeatherCache = {};

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
let weatherRequest = 0;

/* ---------------- SETTINGS & STORAGE ---------------- */

function loadSettings() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("weathergpt_settings_v1");
        if (!raw) return { ...DEFAULT_SETTINGS };
        const p = JSON.parse(raw);
        return {
            baseUrl: (p.baseUrl || DEFAULT_SETTINGS.baseUrl).replace(/\/+$/, ""),
            defaultCity: p.defaultCity || DEFAULT_SETTINGS.defaultCity,
            unit: p.unit === "F" ? "F" : "C",
            darkMode: p.darkMode !== false,
            sidebarCollapsed: Boolean(p.sidebarCollapsed)
        };
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
}

function saveSettings() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch { /* ignore */ }
}

function applyTheme(isDark) {
    settings.darkMode = Boolean(isDark);
    document.documentElement.setAttribute("data-theme", settings.darkMode ? "dark" : "light");
    const toggle = $("darkModeToggle");
    const label = $("darkModeLabel");
    if (toggle) toggle.checked = settings.darkMode;
    if (label) label.textContent = settings.darkMode ? "ON" : "OFF";
    if ($("sysTheme")) $("sysTheme").textContent = settings.darkMode ? "Dark Navy" : "Light";
}

function applyUnitUI() {
    document.querySelectorAll(".unit-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.unit === settings.unit);
    });
    if ($("unitSelect")) $("unitSelect").value = settings.unit;
    if ($("sysUnit")) $("sysUnit").textContent = settings.unit === "F" ? "Fahrenheit (°F)" : "Celsius (°C)";
    if ($("temperatureUnit")) $("temperatureUnit").textContent = tempSuffix();
}

function applySidebarCollapse(collapsed) {
    settings.sidebarCollapsed = Boolean(collapsed);
    $("appShell").classList.toggle("sidebar-collapsed", settings.sidebarCollapsed);
}

/* ---------------- HELPERS ---------------- */

/* Converts the backend's response shapes into the fields the screens read. */
function adapt(data) {
  if (!data || typeof data !== "object") return data;
  const place = data.location?.name;
  if (data.current) {
    const c = data.current;
    return { city: place, temperature: c.temperature_c, feels_like: c.feels_like_c, description: c.condition,
      humidity: c.humidity_percent, wind_speed: c.wind_speed_kmh };
  }
  if (Array.isArray(data.daily)) {
    return { daily: data.daily.map((d) => ({ date: d.date, description: d.condition, max_temp: d.max_temperature_c,
      min_temp: d.min_temperature_c, rain_probability: d.rain_probability_percent })) };
  }
  if (Array.isArray(data.alerts)) {
    return { alerts: data.alerts.map((a) => {
      const name = String(a.type || "weather alert").replace(/_/g, " ");
      return { ...a, title: a.title || name.charAt(0).toUpperCase() + name.slice(1), city: a.city || place };
    }) };
  }
  return data;
}

function firstDefined(object, keys, fallback = null) {
    if (!object || typeof object !== "object") return fallback;
    for (const key of keys) {
        if (object[key] !== undefined && object[key] !== null && object[key] !== "") {
            return object[key];
        }
    }
    return fallback;
}

function formatTemp(valueC) {
    if (valueC === null || valueC === undefined || Number.isNaN(Number(valueC))) return null;
    const c = Number(valueC);
    return settings.unit === "F" ? Math.round((c * 9) / 5 + 32) : Math.round(c);
}

function tempSuffix() {
    return settings.unit === "F" ? "°F" : "°C";
}

function weatherEmoji(description = "") {
    const text = String(description).toLowerCase();
    if (text.includes("thunder") || text.includes("storm")) return "⛈️";
    if (text.includes("rain") || text.includes("drizzle") || text.includes("shower")) return "🌧️";
    if (text.includes("snow") || text.includes("ice") || text.includes("sleet")) return "❄️";
    if (text.includes("mist") || text.includes("fog") || text.includes("haze")) return "🌫️";
    if (text.includes("cloud")) return text.includes("partly") ? "⛅" : "☁️";
    if (text.includes("clear") || text.includes("sun")) return "☀️";
    return "🌤️";
}

function setStatus(message, type = "info") {
    const banner = $("statusMessage");
    $("statusBannerText").textContent = message;
    banner.classList.toggle("error-text", type === "error");
    banner.classList.toggle("success-text", type === "success");
}

function setEndpointStatus(key, state, label) {
    const el = $(`ep-${key}`);
    if (!el) return;
    el.textContent = label;
    el.classList.toggle("ok", state === "ok");
    el.classList.toggle("err", state === "err");
}

function setBackendHealthUI(isOnline, message) {
    const healthPill = $("healthPill");
    const healthDot = $("healthDot");
    const sidebarDot = $("sidebarStatusDot");

    healthPill.classList.toggle("online", isOnline);
    healthPill.classList.toggle("offline", !isOnline);
    healthDot.classList.toggle("online", isOnline);
    healthDot.classList.toggle("offline", !isOnline);
    sidebarDot.classList.toggle("online", isOnline);
    sidebarDot.classList.toggle("offline", !isOnline);

    $("healthLabel").textContent = isOnline ? "Online" : "Offline";
    $("sidebarStatusText").textContent = isOnline ? "Connected" : "Offline";
    if ($("sidebarApiUrl")) $("sidebarApiUrl").textContent = "";
    if ($("sysApiBase")) $("sysApiBase").textContent = isOnline ? "Connected (hidden)" : "Not connected";

    if (message) setStatus(message, isOnline ? "success" : "error");
}

function updateActiveCityUI(city) {
    activeCity = city;
    $("cityInput").value = city;
    $("cityName").textContent = city;
    $("headerCityLabel").textContent = city;
    $("forecastCityTitle").textContent = `${forecastDays}-Day Forecast — ${city}`;
    $("chatContextCity").textContent = `City: ${city}`;
}

async function requestJson(path, options = {}) {
    const response = await fetch(`${settings.baseUrl}${path}`, {
    ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });
    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(detail || `HTTP ${response.status}`);
    }
    const ct = response.headers.get("content-type") || "";
    return ct.includes("application/json") ? adapt(await response.json()) : response.text();
}

/* ---------------- CLOCK & NAVIGATION ---------------- */

function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    $("liveClock").textContent = `${hh}:${mm}`;
}

function switchView(viewName) {
    document.querySelectorAll(".view").forEach((v) => {
        v.classList.toggle("active", v.id === `view-${viewName}`);
    });
    document.querySelectorAll(".nav-item").forEach((b) => {
        b.classList.toggle("active", b.dataset.view === viewName);
    });
    $("pageTitle").textContent = VIEW_TITLES[viewName] || "Dashboard";
    closeMobileSidebar();
}

function openMobileSidebar() {
    $("sidebar").classList.add("open");
    $("sidebarBackdrop").classList.add("open");
}

function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebarBackdrop").classList.remove("open");
}

/* ---------------- /HEALTH ---------------- */

async function checkHealth(announce = false) {
    try {
        await requestJson("/health");
        setEndpointStatus("health", "ok", "Online");
        setBackendHealthUI(true, announce ? "Connected to weather service." : null);
        return true;
    } catch (err) {
        setEndpointStatus("health", "err", "Offline");
        setBackendHealthUI(false, announce ? `Weather service unreachable (${err.message}).` : null);
        return false;
    }
}

/* ---------------- /WEATHER ---------------- */


/* ---------------- ONE CURATED LANDMARK IMAGE PER CITY ---------------- */

const CITY_LANDMARKS = {
    "mumbai": "Taj Mahal Palace Mumbai",
    "pune": "Sinhagad Fort Pune",
    "nagpur": "Deekshabhoomi Nagpur",
    "jaipur": "Hawa Mahal Jaipur",
    "delhi": "India Gate New Delhi",
    "agra": "Taj Mahal Agra",
    "bengaluru": "Vidhana Soudha Bengaluru",
    "bangalore": "Vidhana Soudha Bengaluru",
    "hyderabad": "Charminar Hyderabad",
    "kolkata": "Victoria Memorial Kolkata",
    "chennai": "Marina Beach Chennai",
    "ahmedabad": "Sabarmati Riverfront Ahmedabad",
    "udaipur": "Lake Pichola Udaipur",
    "varanasi": "Dashashwamedh Ghat Varanasi",
    "srinagar": "Dal Lake Srinagar",
    "amritsar": "Golden Temple Amritsar",
    "mysuru": "Mysore Palace Mysuru",
    "mysore": "Mysore Palace Mysuru",
    "jodhpur": "Mehrangarh Fort Jodhpur",
    "jaisalmer": "Jaisalmer Fort",
    "lucknow": "Bara Imambara Lucknow",
    "bhopal": "Taj ul Masajid Bhopal",
    "guwahati": "Kamakhya Temple Guwahati",
    "madurai": "Meenakshi Amman Temple Madurai",
    "visakhapatnam": "RK Beach Visakhapatnam",
    "vizag": "RK Beach Visakhapatnam",
    "nashik": "Trimbakeshwar Temple Nashik",
    "paris": "Eiffel Tower Paris",
    "london": "Big Ben Westminster London",
    "new york": "Statue of Liberty New York",
    "tokyo": "Tokyo Tower Japan",
    "dubai": "Burj Khalifa Dubai",
    "singapore": "Marina Bay Sands Singapore",
    "rome": "Colosseum Rome",
    "sydney": "Sydney Opera House",
    "cape town": "Table Mountain Cape Town"
};

const citySceneCache = new Map();

async function setCityScene(cityName) {
    const image = document.getElementById("citySceneImage");
    if (!image) return;

    const city = String(cityName || "").trim();
    if (!city) return;

    const key = city.toLowerCase();
    const landmark = CITY_LANDMARKS[key] || `${city} famous landmark cityscape`;
    image.alt = `${landmark} — ${city}`;

    if (citySceneCache.has(key)) {
        image.src = citySceneCache.get(key);
        return;
    }

    // Search Wikimedia Commons for a landmark-specific photograph.
    // The query is fixed to the selected city's best-known attraction;
    // it does not vary with weather or time of day.
    const params = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: `filetype:bitmap ${landmark}`,
        gsrnamespace: "6",
        gsrlimit: "8",
        prop: "imageinfo",
        iiprop: "url",
        iiurlwidth: "1800",
        format: "json",
        origin: "*"
    });

    try {
        const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`);
        if (!response.ok) throw new Error("Image search unavailable");
        const payload = await response.json();
        const pages = Object.values(payload?.query?.pages || {});
        const candidate = pages.find((page) => {
            const title = String(page.title || "").toLowerCase();
            return /\.(jpe?g|png|webp)$/i.test(title) && page.imageinfo?.[0]?.thumburl;
        });
        const imageUrl = candidate?.imageinfo?.[0]?.thumburl;
        if (!imageUrl) throw new Error("No landmark photo found");

        citySceneCache.set(key, imageUrl);
        image.src = imageUrl;
    } catch (error) {
        // Keep the existing weather hero gradient if no verified photo is returned.
        image.removeAttribute("src");
        console.warn(`Could not load a landmark image for ${city}:`, error);
    }
}

function renderCurrentWeather(data, requestedCity) {
    lastWeatherData = data;
    const city = firstDefined(data, ["city", "name", "location"], requestedCity);
    const temp = formatTemp(firstDefined(data, ["temperature", "temp", "temp_c", "current_temp"]));
    const feels = formatTemp(firstDefined(data, ["feels_like", "feelslike_c", "apparent_temperature"]));
    const desc = firstDefined(data, ["description", "condition", "weather"], "Current conditions");
    const humidity = firstDefined(data, ["humidity", "humidity_percent", "relative_humidity"]);
    const wind = firstDefined(data, ["wind_speed", "wind", "wind_kph", "windspeed"]);
    const pressure = firstDefined(data, ["pressure", "pressure_hpa", "surface_pressure"]);
    const visibility = firstDefined(data, ["visibility", "visibility_km"]);
    const sunrise = firstDefined(data, ["sunrise"]);
    const sunset = firstDefined(data, ["sunset"]);

    updateActiveCityUI(city);
    setCityScene(city);

    $("temperature").textContent = temp === null ? "--" : temp;
    $("temperatureUnit").textContent = tempSuffix();
    $("feelsLike").textContent = feels === null ? `--${tempSuffix()}` : `${feels}${tempSuffix()}`;
    $("conditionText").textContent = desc;
    $("humidity").textContent = humidity === null ? "--%" : `${Math.round(Number(humidity))}%`;
    $("windSpeed").textContent = wind === null ? "-- km/h" : `${Math.round(Number(wind))} km/h`;
    $("pressure").textContent = pressure === null ? "-- hPa" : `${Math.round(Number(pressure))} hPa`;
    $("visibility").textContent = visibility === null ? "-- km" : `${Number(visibility).toFixed(1)} km`;
    $("sunrise").textContent = sunrise ? (String(sunrise).match(/\d{1,2}:\d\d(\s?[AP]M)?/i)?.[0] ?? "--:--") : "--:--";
    $("sunset").textContent = sunset ? (String(sunset).match(/\d{1,2}:\d\d(\s?[AP]M)?/i)?.[0] ?? "--:--") : "--:--";
    const hint = (id, text) => { $(id).nextElementSibling.textContent = text; };
  hint("humidity", humidity === null ? "Not provided" : humidity >= 70 ? "Humid, feels sticky" : humidity >= 35 ? "Comfortable" : "Dry air");
  hint("windSpeed", wind === null ? "Not provided" : wind < 12 ? "Light breeze" : wind < 30 ? "Breezy" : "Strong wind");
  hint("pressure", pressure === null ? "Not provided" : pressure < 1005 ? "Low, unsettled" : pressure > 1020 ? "High, settled" : "Normal range");
  hint("visibility", visibility === null ? "Not provided" : visibility >= 8 ? "Clear view" : visibility >= 3 ? "Hazy" : "Poor, drive carefully");
  $("updatedAt").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

/* ---------------- /FORECAST + TREND CHART ---------------- */

function extractDaysArray(payload) {
    if (Array.isArray(payload)) return payload;
    return firstDefined(payload, ["forecast", "daily", "days", "list"], []);
}

function renderTrendChart(days) {
    const container = $("trendChart");
    const points = days
        .map((d, i) => ({
            label: i === 0 ? "Today" : (firstDefined(d, ["date", "day"], `D${i + 1}`) || "").toString().slice(-5),
            high: formatTemp(firstDefined(d, ["max_temp", "temp_max", "max", "max_temp_c", "temperature"])),
            low: formatTemp(firstDefined(d, ["min_temp", "temp_min", "min", "min_temp_c"]))
        }))
        .filter((p) => p.high !== null || p.low !== null);

    if (points.length < 2) {
        container.innerHTML = `<div class="empty-state">Not enough forecast temperature points to draw trend chart.</div>`;
        return;
    }

    const vals = [];
    points.forEach((p) => {
        if (p.high !== null) vals.push(p.high);
        if (p.low !== null) vals.push(p.low);
    });
    const minVal = Math.min(...vals) - 2;
    const maxVal = Math.max(...vals) + 2;
    const span = Math.max(1, maxVal - minVal);

    const w = 720;
    const h = 190;
    const padX = 44;
    const padTop = 28;
    const padBot = 36;
    const stepX = (w - padX * 2) / (points.length - 1);
    const yFor = (v) => padTop + ((maxVal - v) / span) * (h - padTop - padBot);

    const highCoords = points.map((p, i) => p.high !== null ? [padX + i * stepX, yFor(p.high), p.high] : null).filter(Boolean);
    const lowCoords = points.map((p, i) => p.low !== null ? [padX + i * stepX, yFor(p.low), p.low] : null).filter(Boolean);

    const linePath = (arr) => arr.map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");

    container.innerHTML = `
        <svg class="trend-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Temperature trend chart">
            <line x1="${padX}" y1="${padTop}" x2="${w - padX}" y2="${padTop}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="4 4"/>
            <line x1="${padX}" y1="${h - padBot}" x2="${w - padX}" y2="${h - padBot}" stroke="rgba(148,163,184,0.18)"/>
            ${highCoords.length >= 2 ? `<path d="${linePath(highCoords)}" fill="none" stroke="#FFB21A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
            ${lowCoords.length >= 2 ? `<path d="${linePath(lowCoords)}" fill="none" stroke="#25A9E8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
            ${highCoords.map(([x, y, v]) => `
                <circle cx="${x}" cy="${y}" r="4" fill="#FFB21A"/>
                <text x="${x}" y="${y - 9}" text-anchor="middle" fill="#F8FAFC" font-size="11" font-weight="600">${v}°</text>
            `).join("")}
            ${lowCoords.map(([x, y, v]) => `
                <circle cx="${x}" cy="${y}" r="4" fill="#25A9E8"/>
                <text x="${x}" y="${y + 16}" text-anchor="middle" fill="#94A3B8" font-size="11">${v}°</text>
            `).join("")}
            ${points.map((p, i) => `
                <text x="${padX + i * stepX}" y="${h - 10}" text-anchor="middle" fill="#64748B" font-size="11">${esc(p.label)}</text>
            `).join("")}
        </svg>
    `;
}

function renderForecast(payload) {
    lastForecastPayload = payload;
    const days = extractDaysArray(payload);
    if (days?.length && days.length < 7 && !payload.filled) fillWeek(payload, days);
    const preview = $("forecastPreview");
    const grid = $("forecastGrid");
    preview.innerHTML = "";
    grid.innerHTML = "";

    if (!Array.isArray(days) || days.length === 0) {
        preview.innerHTML = `<div class="empty-state">No forecast entries returned by backend.</div>`;
        grid.innerHTML = `<div class="empty-state">Forecast data is not available for this location.</div>`;
        $("trendChart").innerHTML = `<div class="empty-state">No forecast data available for trend visualization.</div>`;
        return;
    }

    const sliced = days.slice(0, 7);
  renderTrendChart(days.slice(0, forecastDays));

    sliced.forEach((day, index) => {
        const dateValue = firstDefined(day, ["date", "datetime", "day"]);
        const dateObj = dateValue ? new Date(/^\d{4}-\d\d-\d\d$/.test(dateValue) ? `${dateValue}T00:00` : dateValue) : new Date(Date.now() + index * 86400000);
        const dayShort = index === 0 ? "Today" : dateObj.toLocaleDateString(undefined, { weekday: "short" });
        const dateLabel = Number.isNaN(dateObj.getTime()) ? "" : dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" });

        const high = formatTemp(firstDefined(day, ["max_temp", "temp_max", "max", "max_temp_c", "temperature"]));
        const low = formatTemp(firstDefined(day, ["min_temp", "temp_min", "min", "min_temp_c"]));
        const desc = firstDefined(day, ["description", "condition", "weather"], "Forecast");
        const rainProb = firstDefined(day, ["rain_probability", "precipitation_probability", "pop", "chance_of_rain"]);
        const icon = weatherEmoji(desc);

        // Dashboard 7-day strip card
        const stripCard = document.createElement("div");
        stripCard.className = `forecast-strip-card ${index === 0 ? "today" : ""}`;
        stripCard.innerHTML = `
            <div class="f-day">${dayShort}</div>
            <div class="f-icon">${icon}</div>
            <div class="f-temp">${high === null ? "--" : `${high}°`}</div>
            <div class="f-low">${low === null ? "--" : `${low}°`}</div>
        `;
        preview.appendChild(stripCard);

        // Forecast page detailed card
        const card = document.createElement("article");
        card.className = `forecast-day ${index === 0 ? "today" : ""}`;
        const rainVal = rainProb === null ? null : Math.max(0, Math.min(100, Math.round(Number(rainProb))));
        card.innerHTML = `
            <div class="day-name">${dayShort}</div>
            <div class="day-date">${dateLabel}</div>
            <div class="day-icon">${icon}</div>
            <div class="day-condition">${esc(desc)}</div>
            <div class="day-temp">${high === null ? "--" : `${high}${tempSuffix()}`} <span>/ ${low === null ? "--" : `${low}${tempSuffix()}`}</span></div>
            ${rainVal !== null ? `
                <div class="rain-bar-wrap">
                    <div class="rain-label">Rain ${rainVal}%</div>
                    <div class="rain-bar"><div class="rain-bar-fill" style="width:${rainVal}%"></div></div>
                </div>
            ` : ""}
        `;
        if (index < forecastDays) grid.appendChild(card);
  });
}

/* ---------------- /ALERTS ---------------- */

function classifySeverity(raw = "") {
    const s = String(raw).toLowerCase();
    if (s.includes("severe") || s.includes("extreme") || s.includes("high") || s.includes("red")) return "severe";
    if (s.includes("info") || s.includes("low") || s.includes("advisory")) return "info";
    return "moderate";
}

function renderAlerts(payload) {
    const alerts = Array.isArray(payload) ? payload : firstDefined(payload, ["alerts", "items", "warnings", "data"], []);
    const preview = $("alertsPreview");
    const list = $("alertsList");
    preview.innerHTML = "";
    list.innerHTML = "";

    let severe = 0, moderate = 0, info = 0;

    const arr = Array.isArray(alerts) ? alerts : [];
    $("navAlertCount").textContent = String(arr.length);
    $("alertsUpdatedAt").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;

    if (arr.length === 0) {
        $("alertCountSevere").textContent = "0";
        $("alertCountModerate").textContent = "0";
        $("alertCountInfo").textContent = "0";
        const msg = "No active weather alerts reported by backend.";
        preview.innerHTML = `<div class="empty-state">${msg}</div>`;
        list.innerHTML = `<div class="empty-state">${msg}</div>`;
        return;
    }

    arr.forEach((alert, idx) => {
        const title = firstDefined(alert, ["title", "event", "headline", "type"], "Weather Alert");
        const sevRaw = firstDefined(alert, ["severity", "level", "priority"], "Moderate");
        const sevClass = classifySeverity(sevRaw);
        if (sevClass === "severe") severe++;
        else if (sevClass === "info") info++;
        else moderate++;

        const desc = firstDefined(alert, ["description", "message", "summary", "detail"], "No details provided.");
        const area = firstDefined(alert, ["city", "area", "region", "location"], "");

        const card = document.createElement("article");
        card.className = `alert-card severity-${sevClass}`;
        card.innerHTML = `
            <div class="alert-card-head">
                <div class="alert-title">${esc(title)}</div>
                <span class="severity-badge">${esc(sevRaw)}</span>
            </div>
            <p class="alert-desc">${esc(desc)}</p>
            ${area ? `<div class="alert-meta">Location: ${esc(area)}</div>` : ""}
        `;
        list.appendChild(card);
        if (idx < 2) preview.appendChild(card.cloneNode(true));
    });

    $("alertCountSevere").textContent = String(severe);
    $("alertCountModerate").textContent = String(moderate);
    $("alertCountInfo").textContent = String(info);
}

async function loadAlerts() {
    try {
        const payload = await requestJson(`/alerts?city=${encodeURIComponent(activeCity)}`);
        setEndpointStatus("alerts", "ok", "Online");
        renderAlerts(payload);
    } catch (err) {
        setEndpointStatus("alerts", "err", "Offline");
        $("alertsPreview").innerHTML = `<div class="empty-state">Unable to load alerts (${esc(err.message)}).</div>`;
        $("alertsList").innerHTML = `<div class="empty-state">Could not reach GET /alerts (${esc(err.message)}).</div>`;
    }
}

/* ---------------- FETCH WEATHER + FORECAST ---------------- */

async function fetchWeatherBundle(city) {
    const requestedCity = (city || $("cityInput").value).trim();
    if (!requestedCity) {
        setStatus("Enter a city name to search weather.", "error");
        return;
    }

    const ticket = ++weatherRequest;
  const btn = $("searchButton");
    btn.disabled = true;
    btn.classList.add("is-loading");
    setStatus(`Loading weather for ${requestedCity}...`);

    try {
        const q = `?city=${encodeURIComponent(requestedCity)}`;
        const weather = await requestJson(`/weather${q}`);
        setEndpointStatus("weather", "ok", "Online");
        setBackendHealthUI(true);
        if (ticket !== weatherRequest) return;
    renderCurrentWeather(weather, requestedCity);
    loadAlerts();

        try {
            const forecast = await requestJson(`/forecast${q}&days=7`);
      if (ticket !== weatherRequest) return;
            setEndpointStatus("forecast", "ok", "Online");
            renderForecast(forecast);
        } catch (fErr) {
            setEndpointStatus("forecast", "err", "Error");
            $("forecastPreview").innerHTML = `<div class="empty-state">Forecast unavailable (${esc(fErr.message)}).</div>`;
            $("forecastGrid").innerHTML = `<div class="empty-state">Current weather loaded, but /forecast failed (${esc(fErr.message)}).</div>`;
        }

        setStatus(`Weather updated for ${requestedCity}.`, "success");
    $("cityInput").value = activeCity;
    } catch (err) {
    if (ticket !== weatherRequest) return;
    $("cityInput").value = activeCity;
    setEndpointStatus("weather", "err", "Offline");
        setBackendHealthUI(false, `Could not load weather from ${settings.baseUrl}/weather?city=${requestedCity}. (${err.message})`);
    } finally {
        btn.disabled = false;
        btn.classList.remove("is-loading");
    }
}

/* ---------------- /CHAT WITH PERSISTED HISTORY ---------------- */

function loadChatHistory() {
    try {
        const raw = localStorage.getItem(CHAT_STORAGE_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

function saveChatHistory(list) {
    try {
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(list.slice(-40)));
    } catch { /* ignore */ }
}

function renderChatHistory() {
    const container = $("chatMessages");
    container.innerHTML = "";
    const history = loadChatHistory();
    if (history.length === 0) {
        appendChatBubble("Hello! I'm WeatherGPT. Ask me about today's weather, rain probability, forecasts, or active alerts.", "assistant", false);
        return;
    }
    history.forEach((m) => appendChatBubble(m.text, m.sender, false, m.time));
}

function appendChatBubble(text, sender, persist = true, timeStr = null, isTyping = false) {
    const row = document.createElement("div");
    row.className = `message ${sender === "user" ? "user-message" : "assistant-message"}`;

    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent = sender === "user" ? "YOU" : "AI";

    const body = document.createElement("div");
    body.className = "message-body";

    const timestamp = timeStr || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    if (isTyping) {
        body.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;
    } else {
        const p = document.createElement("p");
        p.textContent = text;
        const t = document.createElement("time");
        t.textContent = timestamp;
        body.append(p, t);
        if (persist) {
            const history = loadChatHistory();
            history.push({ sender, text, time: timestamp });
            saveChatHistory(history);
        }
    }

    row.append(avatar, body);
    const container = $("chatMessages");
    container.appendChild(row);
    container.scrollTop = container.scrollHeight;
    return row;
}

async function sendChatMessage(rawMessage) {
    const question = (rawMessage || $("chatInput").value).trim();
    if (!question || $("chatSendBtn").disabled) return;

  appendChatBubble(question, "user", true);
    $("chatInput").value = "";

    const btn = $("chatSendBtn");
    btn.disabled = true;
    const typingEl = appendChatBubble("", "assistant", false, null, true);

    try {
        const result = await requestJson("/chat", {
            method: "POST",
            body: JSON.stringify({ question, city: activeCity })
        });
        setEndpointStatus("chat", "ok", "Online");
        const answer = firstDefined(result, ["response", "answer", "reply", "message"]);
        typingEl.remove();
        appendChatBubble(answer || "Backend responded without a recognized reply field.", "assistant", true);
    } catch (err) {
        setEndpointStatus("chat", "err", "Offline");
        typingEl.remove();
        appendChatBubble(`Could not reach POST /chat at ${settings.baseUrl} (${err.message}).`, "assistant", false);
    } finally {
        btn.disabled = false;
    }
}

/* ---------------- /LOCATIONS ---------------- */

function normalizeLocations(payload) {
    const arr = Array.isArray(payload) ? payload : firstDefined(payload, ["locations", "items", "cities", "data"], []);
    if (!Array.isArray(arr)) return [];
    return arr.map((item, idx) => {
        if (typeof item === "string") return { id: item, city: item };
        return {
            id: firstDefined(item, ["id", "location_id", "city", "name"], idx),
            city: firstDefined(item, ["city", "name", "location"], String(item))
        };
    });
}

function renderLocations() {
    const filter = ($("filterLocationInput")?.value || "").trim().toLowerCase();
    const grid = $("locationsGrid");
    const preview = $("savedLocationsPreview");
    grid.innerHTML = "";
    preview.innerHTML = "";

    $("navLocationCount").textContent = String(savedLocations.length);

    const visible = filter
        ? savedLocations.filter((l) => l.city.toLowerCase().includes(filter))
        : savedLocations;

    if (savedLocations.length === 0) {
        const msg = "No saved locations returned by /locations.";
        grid.innerHTML = `<div class="empty-state">${msg}</div>`;
        preview.innerHTML = `<div class="empty-state">${msg}</div>`;
        return;
    }

    if (visible.length === 0) {
        grid.innerHTML = `<div class="empty-state">No saved cities match "${esc(filter)}".</div>`;
    }

    // Dashboard compact preview (up to 4)
    savedLocations.slice(0, 4).forEach((loc) => {
        const cached = locationWeatherCache[loc.city];
        const t = cached ? formatTemp(firstDefined(cached, ["temperature", "temp", "temp_c", "current_temp"])) : null;
        const mini = document.createElement("div");
        mini.className = "saved-mini-card";
        mini.innerHTML = `
            <span class="saved-mini-name">${esc(loc.city)}</span>
            <span class="saved-mini-temp">${t === null ? "--°" : `${t}${tempSuffix()}`}</span>
        `;
        mini.addEventListener("click", () => {
            fetchWeatherBundle(loc.city);
            switchView("dashboard");
        });
        preview.appendChild(mini);
    });

    // Full Saved Locations page
    visible.forEach((loc) => {
        const cached = locationWeatherCache[loc.city];
        const t = cached ? formatTemp(firstDefined(cached, ["temperature", "temp", "temp_c", "current_temp"])) : null;
        const cond = cached ? firstDefined(cached, ["description", "condition", "weather"], "Loaded") : "Loading...";

        const card = document.createElement("article");
        card.className = "location-card";
        card.innerHTML = `
            <div class="location-card-head">
                <span class="location-city">${esc(loc.city)}</span>
                <span class="location-temp">${t === null ? "--°" : `${t}${tempSuffix()}`}</span>
            </div>
            <div class="location-meta">${esc(cond)}</div>
            <div class="location-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-load-city="${esc(loc.city)}">Open</button>
                <button class="btn btn-danger-outline btn-sm" type="button" data-del-id="${esc(loc.id)}">Remove</button>
            </div>
        `;
        grid.appendChild(card);

        if (!cached) {
            requestJson(`/weather?city=${encodeURIComponent(loc.city)}`)
                .then((w) => {
                    locationWeatherCache[loc.city] = w;
                    renderLocations();
                })
                .catch(() => {
                    const meta = card.querySelector(".location-meta");
                    if (meta) meta.textContent = "Backend unavailable";
                });
        }
    });

    grid.querySelectorAll("[data-load-city]").forEach((btn) => {
        btn.addEventListener("click", () => {
            fetchWeatherBundle(btn.dataset.loadCity);
            switchView("dashboard");
        });
    });

    grid.querySelectorAll("[data-del-id]").forEach((btn) => {
        btn.addEventListener("click", () => deleteLocation(btn.dataset.delId));
    });
}

async function loadLocations() {
    try {
        const payload = await requestJson("/locations");
        setEndpointStatus("locations", "ok", "Online");
        savedLocations = normalizeLocations(payload);
        $("locationsStatusMessage").textContent = `${savedLocations.length} saved cities`;
        renderLocations();
    } catch (err) {
        setEndpointStatus("locations", "err", "Offline");
        $("locationsStatusMessage").textContent = `Could not reach /locations (${err.message}).`;
        $("locationsGrid").innerHTML = `<div class="empty-state">Unable to load /locations (${esc(err.message)}).</div>`;
        $("savedLocationsPreview").innerHTML = `<div class="empty-state">Saved locations unavailable (${esc(err.message)}).</div>`;
    }
}

async function addLocation(cityName) {
    const city = (cityName || $("newLocationInput").value).trim();
    if (!city) return;
  if (savedLocations.some((l) => l.city.toLowerCase() === city.toLowerCase())) {
    $("locationsStatusMessage").textContent = `${city} is already saved.`;
    return;
  }
  try {
        await requestJson("/locations", {
            method: "POST",
            body: JSON.stringify({ city })
        });
        $("newLocationInput").value = "";
        await loadLocations();
    } catch (err) {
        $("locationsStatusMessage").textContent = `Failed to save "${city}" (${err.message}).`;
    }
}

async function deleteLocation(id) {
    try {
        await requestJson(`/locations/${encodeURIComponent(id)}`, { method: "DELETE" });
        await loadLocations();
    } catch (err) {
        $("locationsStatusMessage").textContent = `Failed to remove location (${err.message}).`;
    }
}

/* ---------------- EVENTS & BOOTSTRAP ---------------- */

function bindEvents() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
    document.querySelectorAll("[data-view-jump]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.preventDefault();
            switchView(btn.dataset.viewJump);
        });
    });

    $("sidebarCollapseBtn").addEventListener("click", () => {
        applySidebarCollapse(!settings.sidebarCollapsed);
        saveSettings();
    });

    $("menuToggle").addEventListener("click", openMobileSidebar);
    $("sidebarClose").addEventListener("click", closeMobileSidebar);
    $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

    $("searchForm").addEventListener("submit", (e) => {
        e.preventDefault();
        fetchWeatherBundle();
    });

    $("refreshTelemetryBtn").addEventListener("click", () => fetchWeatherBundle(activeCity));
    $("saveCurrentCityBtn").addEventListener("click", () => {
        addLocation(activeCity);
        switchView("locations");
    });

    // Quick Header Unit Toggle
    document.querySelectorAll(".unit-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            settings.unit = btn.dataset.unit === "F" ? "F" : "C";
            saveSettings();
            applyUnitUI();
            if (lastWeatherData) renderCurrentWeather(lastWeatherData, activeCity);
            if (lastForecastPayload) renderForecast(lastForecastPayload);
            if (savedLocations.length) renderLocations();
        });
    });

    // Forecast range
    document.querySelectorAll(".day-range-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".day-range-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            forecastDays = Number(btn.dataset.days) || 7;
            $("forecastCityTitle").textContent = `${forecastDays}-Day Forecast — ${activeCity}`;
            if (lastForecastPayload) renderForecast(lastForecastPayload);
    });
  });

    // Alerts
    $("refreshAlertsBtn").addEventListener("click", loadAlerts);

    // Chat
    $("chatForm").addEventListener("submit", (e) => {
        e.preventDefault();
        sendChatMessage();
    });
    $("clearChatBtn").addEventListener("click", () => {
        localStorage.removeItem(CHAT_STORAGE_KEY);
        renderChatHistory();
    });
    document.querySelectorAll(".suggestion").forEach((btn) => {
        btn.addEventListener("click", () => sendChatMessage(btn.textContent));
    });

    // Locations
    $("addLocationForm").addEventListener("submit", (e) => {
        e.preventDefault();
        addLocation();
    });
    $("filterLocationInput").addEventListener("input", renderLocations);
    $("refreshLocationsBtn").addEventListener("click", loadLocations);

    // Settings
    $("apiBaseUrlInput").value = settings.baseUrl;
    $("defaultCityInput").value = settings.defaultCity;

    $("settingsForm").addEventListener("submit", (e) => {
        e.preventDefault();
        settings.baseUrl = $("apiBaseUrlInput").value.trim().replace(/\/+$/, "");
        settings.defaultCity = $("defaultCityInput").value.trim() || "Nagpur";
        settings.unit = $("unitSelect").value === "F" ? "F" : "C";
        activeCity = settings.defaultCity;
    saveSettings();
    applyUnitUI();
    setStatus("Configuration saved.", "success");
        if (lastWeatherData) renderCurrentWeather(lastWeatherData, activeCity);
        if (lastForecastPayload) renderForecast(lastForecastPayload);
        bootstrapData();
    });

    $("testHealthBtn").addEventListener("click", () => checkHealth(true));
    $("statusRetryBtn").addEventListener("click", bootstrapData);

    $("darkModeToggle").addEventListener("change", (e) => {
        applyTheme(e.target.checked);
        saveSettings();
    });
}

async function bootstrapData() {
    updateActiveCityUI(activeCity);
    await checkHealth(false);
    await Promise.allSettled([
        fetchWeatherBundle(activeCity),
        loadAlerts(),
        loadLocations()
    ]);
}

applyTheme(settings.darkMode);
applyUnitUI();
applySidebarCollapse(settings.sidebarCollapsed);
updateClock();
setInterval(updateClock, 1000);
renderChatHistory();
bindEvents();
bootstrapData();

/* The backup provider gives 3 days, so get the remaining days from Open-Meteo. */
async function fillWeek(payload, days) {
    try {
        let place = payload.location;
        if (!place?.latitude) {
            const name = encodeURIComponent(String(activeCity).split(",")[0]);
            place = (await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${name}&count=1`)).json()).results[0];
        }
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto`);
        const d = (await res.json()).daily;
        const text = (c) => c >= 95 ? "Thunderstorm" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "Snow" : c >= 61 ? "Rain" : c >= 51 ? "Drizzle" : c >= 45 ? "Fog" : c === 3 ? "Cloudy" : c === 2 ? "Partly cloudy" : "Clear";
        const extra = d.time.map((date, i) => ({ date, max_temp: d.temperature_2m_max[i], min_temp: d.temperature_2m_min[i], rain_probability: d.precipitation_probability_max[i], description: text(d.weather_code[i]) }))
            .filter((day) => day.date > String(days[days.length - 1].date));
        if (lastForecastPayload !== payload || !extra.length) return;
        renderForecast({ filled: true, daily: [...days, ...extra] });
    } catch { /* keep the days the server sent */ }
}
