/* =========================================
   WEATHERGPT - FRONTEND API CONFIGURATION
========================================= */

const API = {
    baseUrl: "https://weathergpt-backend-pkcy.onrender.com",
    weatherPath: "/weather",
    forecastPath: "/forecast",
    chatPath: "/chat"
};

/* =========================================
   DOM ELEMENTS
========================================= */

const $ = (id) => document.getElementById(id);

const searchForm = $("searchForm");
const searchButton = $("searchButton");

let activeCity = "Nagpur";

/* =========================================
   HELPER FUNCTIONS
========================================= */

function setText(ids, value) {
    for (const id of ids) {
        const element = $(id);
        if (element) {
            element.textContent = value;
            return;
        }
    }
}

function getValue(ids) {
    for (const id of ids) {
        const element = $(id);
        if (element) return element.value.trim();
    }
    return "";
}

/* =========================================
   CURRENT WEATHER
========================================= */

async function getWeather(city) {
    if (!city) return;

    activeCity = city;

    if (searchButton) {
        searchButton.disabled = true;
        searchButton.textContent = "Loading...";
    }

    try {
        const response = await fetch(
            `${API.baseUrl}${API.weatherPath}?city=${encodeURIComponent(city)}`
        );

        if (!response.ok) {
            throw new Error(`Weather API error: ${response.status}`);
        }

        const data = await response.json();

        const current = data.current || data;

        const location = data.location;

        const cityName =
            typeof location === "object" && location !== null
                ? location.name || city
                : location || city;

        setText(["cityName", "city", "location"], cityName);

        setText(
            ["temperature", "temp"],
            `${current.temperature_c ?? current.temperature ?? current.temp ?? "--"}°C`
        );

        setText(
            ["condition", "weatherCondition", "description"],
            current.condition || current.description || "--"
        );

        setText(
            ["humidity", "humidityValue"],
            `${current.humidity_percent ?? current.humidity ?? "--"}%`
        );

        setText(
            ["wind", "windSpeed"],
            `${current.wind_speed_kmh ?? current.wind_speed ?? current.wind ?? "--"} km/h`
        );

        setText(
            ["feelsLike", "feels-like"],
            `${current.feels_like_c ?? current.feels_like ?? "--"}°C`
        );

        setText(
            ["pressure", "pressureValue"],
            current.pressure_hpa
                ? `${current.pressure_hpa} hPa`
                : "-- hPa"
        );

        await getForecast(city);

    } catch (error) {
        console.error("Weather error:", error);
        setText(
            ["errorMessage", "weatherError"],
            "Could not load weather. Please try again."
        );
    } finally {
        if (searchButton) {
            searchButton.disabled = false;
            searchButton.textContent = "Search";
        }
    }
}

/* =========================================
   WEATHER FORECAST
========================================= */

async function getForecast(city) {
    try {
        const response = await fetch(
            `${API.baseUrl}${API.forecastPath}?city=${encodeURIComponent(city)}&days=5`
        );

        if (!response.ok) {
            throw new Error(`Forecast API error: ${response.status}`);
        }

        const payload = await response.json();

        const daily = payload.daily || [];

        const forecastContainer =
            $("forecastContainer") ||
            $("forecast") ||
            $("forecastCards");

        if (!forecastContainer) return;

        forecastContainer.innerHTML = "";

        daily.slice(0, 5).forEach((day) => {
            const date = day.date
                ? new Date(day.date).toLocaleDateString("en-US", {
                    weekday: "short",
                    day: "numeric"
                })
                : "--";

            const condition = day.condition || "Unknown";

            const high = day.max_temperature_c ?? "--";
            const low = day.min_temperature_c ?? "--";

            const card = document.createElement("div");
            card.className = "forecast-card";

            const dateElement = document.createElement("h4");
            dateElement.textContent = date;

            const conditionElement = document.createElement("p");
            conditionElement.textContent = condition;

            const temperatureElement = document.createElement("p");
            temperatureElement.textContent = `${high}° / ${low}°`;

            card.append(
                dateElement,
                conditionElement,
                temperatureElement
            );

            forecastContainer.appendChild(card);
        });

    } catch (error) {
        console.error("Forecast error:", error);
    }
}

/* =========================================
   AI WEATHER CHAT
========================================= */

async function sendMessage(question) {
    if (!question) return;

    try {
        const response = await fetch(
            `${API.baseUrl}${API.chatPath}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    question: question,
                    city: activeCity
                })
            }
        );

        if (!response.ok) {
            throw new Error(`Chat API error: ${response.status}`);
        }

        const data = await response.json();

        return (
            data.answer ||
            data.response ||
            data.message ||
            data.reply ||
            JSON.stringify(data)
        );

    } catch (error) {
        console.error("Chat error:", error);
        return "Sorry, I could not connect to WeatherGPT. Please try again.";
    }
}

/* =========================================
   SEARCH FORM
========================================= */

if (searchForm) {
    searchForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const city = getValue([
            "cityInput",
            "citySearch",
            "searchInput",
            "city"
        ]);

        if (city) {
            getWeather(city);
        }
    });
}

/* =========================================
   INITIAL WEATHER LOAD
========================================= */

getWeather("Nagpur");