/* Heat, rain and air mode. Bands are information only, not official warnings. */
function summarise(hours) {
    const nums = (k) => hours.map((h) => h[k]).filter((v) => v != null).map(Number);
    const feels = nums("feels_like_c"), chance = nums("rain_probability_percent"), mm = nums("precipitation_mm");
    return {
        heat: feels.length ? Math.max(...feels) : null,
        rainChance: chance.length ? Math.max(...chance) : null,
        rainTotal: mm.length ? Math.round(mm.reduce((a, b) => a + b, 0) * 10) / 10 : null,
    };
}

function aqiBand(v) {
    if (v == null) return "Unavailable";
    if (v <= 50) return "Good";
    if (v <= 100) return "Moderate";
    if (v <= 150) return "Unhealthy for sensitive groups";
    if (v <= 200) return "Unhealthy";
    if (v <= 300) return "Very unhealthy";
    return "Hazardous";
}

if (typeof module !== "undefined") module.exports = { summarise, aqiBand };

if (typeof document !== "undefined") (() => {
    const card = document.createElement("section");
    card.className = "card section-block";
    card.innerHTML = `<div class="card-header"><h3>Heat, rain and air</h3></div>
        <button class="btn btn-primary" type="button">Check heat, rain and air</button>
        <div role="status"></div>`;
    $("view-dashboard").prepend(card);
    const button = card.querySelector("button"), out = card.querySelector("[role=status]");
    const show = (v, unit) => (v == null ? "unavailable" : `${esc(String(v))}${unit}`);

    button.addEventListener("click", async () => {
        const city = activeCity;
        button.disabled = true;
        out.textContent = `Checking ${city}…`;
        try {
            const data = await requestJson(`/forecast?city=${encodeURIComponent(city)}&days=2`);
            const { latitude, longitude, timezone } = data.location;
            const now = new Date().toLocaleString("sv-SE", { timeZone: timezone }).slice(0, 13);
            const s = summarise(data.hourly.filter((h) => h.time.replace("T", " ").slice(0, 13) >= now).slice(0, 12));

            let air = null;
            try {
                const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi,pm2_5,pm10&timezone=auto`);
                if (res.ok) air = (await res.json()).current;
            } catch { /* air data is optional; heat and rain still show */ }

            out.innerHTML = `<p><strong>Heat (next 12 hours):</strong> peak feels like ${show(s.heat, "°C")}</p>
                <p><strong>Rain (next 12 hours):</strong> highest chance ${show(s.rainChance, "%")}, total ${show(s.rainTotal, " mm")}</p>
                <p><strong>Air now:</strong> ${air && air.us_aqi != null
                    ? `US AQI ${show(air.us_aqi, "")} (${aqiBand(air.us_aqi)}), PM2.5 ${show(air.pm2_5, " µg/m³")}, PM10 ${show(air.pm10, " µg/m³")}`
                    : "unavailable"}</p>
                <p class="helper-text">${esc(city)}. Weather: ${esc(data.source)}. Air: Open-Meteo (CAMS model estimate, not a local station reading). Not an official flood or health warning.</p>`;
        } catch {
            out.textContent = "Couldn’t get the forecast. Check the city name and try again.";
        } finally {
            button.disabled = false;
        }
    });
})();
