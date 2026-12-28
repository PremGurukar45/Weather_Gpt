/* Daily-life scores. Limits are chosen starting values, not official standards. */
function scoreHours(span, kind) {
    const keys = ["rain_probability_percent", "precipitation_mm", "feels_like_c", "wind_speed_kmh", "humidity_percent"];
    if (span.length < 3 || span.some((h) => keys.some((k) => h[k] == null))) return null;
    const max = (k) => Math.max(...span.map((h) => Number(h[k])));
    const rain = max("rain_probability_percent"), mm = max("precipitation_mm");
    const heat = max("feels_like_c"), wind = max("wind_speed_kmh"), hum = max("humidity_percent");
    let score = 100;
    const reasons = [];
    const cut = (bad, points, why) => { if (bad) { score -= points; reasons.push(why); } };
    cut(span.some((h) => [95, 96, 99].includes(h.weather_code) || /thunder/i.test(h.condition)), 100, "thunderstorm forecast");
    const rainCut = kind === "drying" || kind === "spraying" ? 70 : 45;
    if (rain >= 60 || mm >= 0.5) cut(true, rainCut, `rain likely (${rain}%, ${mm} mm)`);
    else cut(rain >= 30, 25, `some rain chance (${rain}%)`);
    if (kind === "drying") {
        cut(span.some((h) => { const hr = Number(h.time.slice(11, 13)); return hr >= 17 || hr < 8; }), 70, "little or no sunlight");
        cut(hum >= 75, 30, `humid air (${hum}%)`);
        cut(wind >= 35, 25, `clothes may blow away (${wind} km/h)`);
    } else if (kind === "bike") {
        cut(wind >= 35, 45, `strong wind (${wind} km/h)`);
        cut(heat >= 41, 35, `high heat (feels ${heat}°C)`);
    } else if (kind === "exercise") {
        if (heat >= 38) cut(true, 60, `high heat (feels ${heat}°C)`);
        else cut(heat >= 33, 25, `warm (feels ${heat}°C)`);
        cut(hum >= 80, 15, `humid (${hum}%)`);
    } else {
        cut(wind >= 15, 60, `spray may drift (${wind} km/h)`);
        cut(heat >= 35, 30, `hot, spray may evaporate (feels ${heat}°C)`);
    }
    score = Math.max(0, score);
    const label = score >= 70 ? "Suitable" : score >= 40 ? "Moderate" : "Poor";
    return { score, label, reasons: reasons.length ? reasons : ["no limit crossed"] };
}

/* Lowers the exercise score for poor air (US AQI). Chosen cut-offs, not medical advice. */
function applyAir(r, aqi) {
    if (!r) return r;
    const reasons = r.reasons.filter((x) => x !== "no limit crossed");
    let score = r.score;
    if (aqi == null) reasons.push("air quality not checked");
    else if (aqi > 100) {
        score = Math.max(0, score - (aqi > 150 ? 65 : 35));
        reasons.push(`poor air (US AQI ${aqi})`);
    }
    const label = score >= 70 ? "Suitable" : score >= 40 ? "Moderate" : "Poor";
    return { score, label, reasons: reasons.length ? reasons : ["no limit crossed"] };
}

if (typeof module !== "undefined") module.exports = { scoreHours, applyAir };

if (typeof document !== "undefined") (() => {
    const names = { drying: "Clothes drying", bike: "Two-wheeler", exercise: "Outdoor exercise", spraying: "Crop spraying" };
    const card = document.createElement("section");
    card.className = "card section-block";
    card.innerHTML = `<div class="card-header"><h3>Daily-life scores</h3></div>
        <button class="btn btn-primary" type="button">Show scores for the next 3 hours</button>
        <div role="status"></div>`;
    $("view-dashboard").prepend(card);
    const button = card.querySelector("button"), out = card.querySelector("[role=status]");
    button.addEventListener("click", async () => {
        const city = activeCity;
        button.disabled = true;
        out.textContent = `Checking the forecast for ${city}…`;
        try {
            const data = await requestJson(`/forecast?city=${encodeURIComponent(city)}&days=2`);
            const now = new Date().toLocaleString("sv-SE", { timeZone: data.location.timezone }).slice(0, 13);
            const hours = data.hourly.filter((h) => h.time.replace("T", " ").slice(0, 13) >= now).slice(0, 3);
            let aqi = null;
            try {
                const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${data.location.latitude}&longitude=${data.location.longitude}&current=us_aqi&timezone=auto`);
                if (res.ok) aqi = (await res.json()).current.us_aqi;
            } catch { /* score still shows, marked as not checked */ }
            const colors = { Suitable: "var(--green)", Moderate: "var(--amber)", Poor: "var(--red)" };
            out.innerHTML = Object.entries(names).map(([kind, name]) => {
                const r = kind === "exercise" ? applyAir(scoreHours(hours, kind), aqi) : scoreHours(hours, kind);
                return r ? `<p><strong>${name}: <span style="color:${colors[r.label]}">${r.score}/100 ${r.label}</span></strong><br>${esc(r.reasons.join("; "))}</p>`
                    : `<p><strong>${name}:</strong> not enough forecast data.</p>`;
            }).join("")
                + `<p class="helper-text">${esc(city)}. Source: ${esc(data.source)}. A forecast estimate, not a guarantee. Before spraying, follow the pesticide label and local agricultural guidance.</p>`;
        } catch {
            out.textContent = "Couldn’t get the forecast. Check the city name and try again.";
        } finally {
            button.disabled = false;
        }
    });
})();
