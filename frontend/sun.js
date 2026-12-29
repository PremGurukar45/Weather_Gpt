/* Real sunrise, sunset, pressure and visibility for the searched city, in that city's local time. */
(() => {
    const adaptResponse = adapt;
    adapt = function (data) {
        const out = adaptResponse(data);
        if (data && data.current && data.location) out.place = data.location; // the adapter drops coordinates
        return out;
    };

    const render = renderCurrentWeather;
    renderCurrentWeather = async function (data, city) {
        render(data, city);
        const place = data && data.place;
        if (!place) return;
        try {
            const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=surface_pressure,visibility&daily=sunrise,sunset&forecast_days=1&timezone=auto`);
            if (!res.ok) return;
            const { current, daily } = await res.json();
            if (lastWeatherData !== data) return; // another city was searched meanwhile
            const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
            set("sunrise", daily.sunrise[0].slice(11, 16));
            set("sunset", daily.sunset[0].slice(11, 16));
            const extra = (id, value, unit) => {
                if (value == null) return;
                set(id, `${value} ${unit}`);
                const hint = document.getElementById(id)?.nextElementSibling;
                if (hint) hint.textContent = "Open-Meteo estimate";
            };
            extra("pressure", current.surface_pressure == null ? null : Math.round(current.surface_pressure), "hPa");
            extra("visibility", current.visibility == null ? null : (current.visibility / 1000).toFixed(1), "km");
        } catch { /* leave the fields unavailable rather than guess */ }
    };
})();