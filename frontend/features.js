/* Should I Go planner + "Was our advice right?" (stored in this browser). */
const ADVICE_KEY = "weathergpt_advice_v1";

function parsePlan(text, nowIso) {
    const t = text.toLowerCase();
    const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (!m) return null;
    let hour = Number(m[1]);
    if (m[3]) {
        if (hour < 1 || hour > 12) return null;
        hour = (hour % 12) + (m[3] === "pm" ? 12 : 0);
    }
    if (hour > 23 || Number(m[2] || 0) > 59) return null;
    const activity = /bike|scooter|two.?wheeler|motorcycle/.test(t) ? "bike"
        : /run|jog|exercise|cycl|cricket|football/.test(t) ? "exercise" : "outing";
    const today = nowIso.slice(0, 10);
    const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
    const past = hour < Number(nowIso.slice(11, 13));
    const date = /tomorrow/.test(t) || (past && !/today/.test(t)) ? tomorrow : today;
    return { activity, date, hour, passed: past && date === today };
}

function problemsAt(hours, i, activity) {
    const span = hours.slice(i, i + 2); // departure hour and the one after
    const need = ["rain_probability_percent", "precipitation_mm", "feels_like_c", "wind_speed_kmh"];
    if (span.length < 2 || span.some((h) => need.some((k) => h[k] == null))) return null;
    const max = (k) => Math.max(...span.map((h) => Number(h[k])));
    const out = [];
    const rain = max("rain_probability_percent"), mm = max("precipitation_mm");
    const heat = max("feels_like_c"), wind = max("wind_speed_kmh");
    if (span.some((h) => [95, 96, 99].includes(h.weather_code) || /thunder/i.test(h.condition))) out.push("thunderstorm forecast");
    if (mm >= 7.5) out.push(`heavy rain (${mm} mm in an hour)`);
    else if (rain >= 60 || mm >= 0.5) out.push(`rain likely (${rain}% chance, ${mm} mm)`);
    if (heat >= (activity === "exercise" ? 38 : 41)) out.push(`high heat (feels like ${heat}°C)`);
    if (wind >= (activity === "bike" ? 35 : 45)) out.push(`strong wind (${wind} km/h)`);
    return out;
}

function decide(hourly, plan) {
    const hours = hourly.map((h) => ({ ...h, time: h.time.replace(" ", "T") }));
    const key = `${plan.date}T${String(plan.hour).padStart(2, "0")}`;
    const i = hours.findIndex((h) => h.time.startsWith(key));
    const problems = i < 0 ? null : problemsAt(hours, i, plan.activity);
    if (!problems) return { verdict: "UNKNOWN", reasons: ["Hourly forecast for that time is not available."], used: [] };
    const used = hours.slice(i, i + 2);
    if (!problems.length) return { verdict: "YES", reasons: ["No rain, heat, wind or storm limit is crossed."], used };
    for (let j = i + 1; j <= i + 4; j++) {
        const later = problemsAt(hours, j, plan.activity);
        if (later && !later.length) return { verdict: "WAIT", reasons: problems, used, better: hours[j].time };
    }
    return { verdict: "NO", reasons: problems, used };
}

function adviceStats(list) {
    const count = (v) => list.filter((a) => a.feedback === v).length;
    const yes = count("yes"), partial = count("partial"), no = count("no");
    const judged = yes + partial + no;
    return { total: list.length, yes, partial, no, judged,
        answered: list.filter((a) => a.feedback).length,
        rate: judged ? Math.round((yes / judged) * 100) : null };
}

if (typeof module !== "undefined") module.exports = { parsePlan, decide, adviceStats };

if (typeof document !== "undefined") (() => {
    const load = () => { try { return JSON.parse(localStorage.getItem(ADVICE_KEY)) || []; } catch { return []; } };
    const save = (l) => { try { localStorage.setItem(ADVICE_KEY, JSON.stringify(l.slice(-100))); } catch { /* storage blocked */ } };
    const card = document.createElement("section");
    card.className = "card section-block";
    card.innerHTML = `<div class="card-header"><h3>Should I go?</h3></div>
        <form class="chat-form" id="planForm">
        <input type="text" id="planInput" maxlength="120" required aria-label="Your plan and time" placeholder="Bike to college at 8 AM">
        <button class="btn btn-primary" type="submit">Check my plan</button></form>
        <div id="planResult" role="status"></div><div id="adviceLog"></div>`;
    $("view-dashboard").prepend(card);
    const colors = { YES: "var(--green)", NO: "var(--red)", WAIT: "var(--amber)", UNKNOWN: "inherit" };

    function renderLog() {
        const list = load(), s = adviceStats(list);
        const rate = s.rate === null ? "No rated advice yet."
            : `Reported success rate: ${s.rate}% from ${s.judged} rating(s) (${s.partial} partly, ${s.no} wrong).`;
        const options = [["", "Was our advice right?"], ["yes", "Yes"], ["partial", "Partly"], ["no", "No"],
            ["skipped", "I didn’t follow it"], ["unknown", "I don’t know"]];
        $("adviceLog").innerHTML = !s.total ? "" : `<p class="helper-text">${rate} Feedback on ${s.answered} of ${s.total}. This is your own feedback, not verified accuracy.</p>`
            + list.slice(-5).reverse().map((a) => `<p>${esc(a.text)} (${esc(a.city)}, ${esc(a.when)}): <strong>${a.verdict}</strong>
            <select data-id="${a.id}" aria-label="Feedback">${options.map(([v, l]) => `<option value="${v}" ${a.feedback === v || (!a.feedback && !v) ? "selected" : ""}>${l}</option>`).join("")}</select></p>`).join("");
    }

    $("adviceLog").addEventListener("change", (e) => {
        const list = load(), item = list.find((a) => String(a.id) === e.target.dataset.id);
        if (!item) return;
        item.feedback = e.target.value || null;
        item.feedbackAt = new Date().toISOString();
        save(list); renderLog();
    });

    $("planForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const out = $("planResult"), text = $("planInput").value.trim(), city = activeCity;
        const button = e.target.querySelector("button");
        button.disabled = true;
        out.textContent = `Checking the forecast for ${city}…`;
        try {
            const data = await requestJson(`/forecast?city=${encodeURIComponent(city)}&days=3`);
            const nowIso = new Date().toLocaleString("sv-SE", { timeZone: data.location.timezone }).replace(" ", "T");
            const plan = parsePlan(text, nowIso);
            if (!plan) { out.textContent = "Add a time, such as 8 AM or 17:30."; return; }
            if (plan.passed) { out.textContent = "That time has passed today. Pick a later time or say tomorrow."; return; }
            const r = decide(data.hourly, plan);
            const when = `${plan.date} ${String(plan.hour).padStart(2, "0")}:00`;
            out.innerHTML = `<h2 style="color:${colors[r.verdict]}">${r.verdict === "UNKNOWN" ? "Can’t tell" : r.verdict}</h2>
                <p>${esc(r.reasons.join("; "))}</p>
                ${r.better ? `<p>Conditions look better from ${esc(r.better.slice(11, 16))}.</p>` : ""}
                ${r.used.map((h) => `<p class="helper-text">${esc(h.time.slice(11, 16))}: ${esc(h.condition)}, feels ${h.feels_like_c}°C, rain ${h.rain_probability_percent}% / ${h.precipitation_mm} mm, wind ${h.wind_speed_kmh} km/h</p>`).join("")}
                <p class="helper-text">${esc(city)}, ${esc(when)}. Source: ${esc(data.source)}. A forecast, not a guarantee.</p>`;
            if (r.verdict !== "UNKNOWN") {
                save([...load(), { id: Date.now(), text, city, when, verdict: r.verdict, reasons: r.reasons, conditions: r.used, feedback: null }]);
                renderLog();
            }
        } catch {
            out.textContent = "Couldn’t get the forecast. Check the city name and try again.";
        } finally {
            button.disabled = false;
        }
    });
    renderLog();
})();
