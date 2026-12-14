

const API = {

    baseUrl: "https" + "://" + "weathergpt-backend-pkcy.onrender.com",

    weatherPath: "/weather",

    forecastPath: "/forecast",

    chatPath: "/chat"

};


const $ = (id) => document.getElementById(id);

const searchForm = $("searchForm");

const searchButton = $("searchButton");

const statusMessage = $("statusMessage");

let activeCity = "Nagpur";


function setStatus(message, isError = false) {

    statusMessage.textContent = message;

    statusMessage.classList.toggle(
        "error-text",
        isError
    );

}



function setSearching(isSearching) {

    searchButton.disabled = isSearching;

    searchButton.classList.toggle(
        "is-loading",
        isSearching
    );

}


async function requestJson(path, options = {}) {

    const response = await fetch(
        `${API.baseUrl}${path}`,
        {
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            },
            ...options
        }
    );

    if (!response.ok) {

        const detail = await response.text();

        throw new Error(
            detail || `Request failed: ${response.status}`
        );

    }

    return response.json();

}


function firstDefined(object, keys, fallback = null) {

    for (const key of keys) {

        if (
            object &&
            object[key] !== undefined &&
            object[key] !== null
        ) {

            return object[key];

        }

    }

    return fallback;

}


function weatherEmoji(description = "") {

    const text = String(description).toLowerCase();

    if (
        text.includes("thunder") ||
        text.includes("storm")
    ) {
        return "⛈️";
    }

    if (
        text.includes("rain") ||
        text.includes("drizzle")
    ) {
        return "🌧️";
    }

    if (text.includes("snow")) {
        return "❄️";
    }

    if (text.includes("cloud")) {

        return text.includes("partly")
            ? "🌤️"
            : "☁️";

    }

    if (
        text.includes("mist") ||
        text.includes("fog")
    ) {
        return "🌫️";
    }

    if (
        text.includes("clear") ||
        text.includes("sun")
    ) {
        return "☀️";
    }

    return "🌤️";

}



function renderCurrentWeather(data, requestedCity) {

    const city = firstDefined(
        data,
        ["city", "name", "location"],
        requestedCity
    );

    const temp = firstDefined(
        data,
        ["temperature", "temp", "temp_c", "current_temp"]
    );

    const description = firstDefined(
        data,
        ["description", "condition", "weather"],
        "Current conditions"
    );

    const humidity = firstDefined(
        data,
        ["humidity", "humidity_percent"]
    );

    const wind = firstDefined(
        data,
        ["wind_speed", "wind", "wind_kph"]
    );

    const feels = firstDefined(
        data,
        ["feels_like", "feelslike_c", "apparent_temperature"]
    );

    const pressure = firstDefined(
        data,
        ["pressure", "pressure_hpa"]
    );


    $("cityName").textContent = city;

    $("temperature").textContent =
        temp === null
            ? "--"
            : Math.round(Number(temp));

    $("conditionText").textContent = description;

    $("currentDescription").textContent = description;

    $("currentIcon").textContent =
        weatherEmoji(description);

    $("humidity").textContent =
        humidity === null
            ? "--%"
            : `${Math.round(Number(humidity))}%`;

    $("windSpeed").textContent =
        wind === null
            ? "-- km/h"
            : `${Math.round(Number(wind))} km/h`;

    $("feelsLike").textContent =
        feels === null
            ? "--°C"
            : `${Math.round(Number(feels))}°C`;

    $("pressure").textContent =
        pressure === null
            ? "-- hPa"
            : `${Math.round(Number(pressure))} hPa`;


    $("updatedAt").textContent =
        `Updated ${new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        })}`;

}


function renderForecast(payload) {

    const days = Array.isArray(payload)
        ? payload
        : firstDefined(
            payload,
            ["forecast", "daily", "days", "list"],
            []
        );

    const grid = $("forecastGrid");

    grid.innerHTML = "";

    if (!Array.isArray(days) || days.length === 0) {

        grid.innerHTML = `
            <div class="empty-state">
                Forecast data is not available for this location.
            </div>
        `;

        return;

    }


    days.slice(0, 5).forEach((day, index) => {

        const dateValue = firstDefined(
            day,
            ["date", "datetime", "day"]
        );

        const date = dateValue
            ? new Date(dateValue)
            : new Date(Date.now() + index * 86400000);

        const label = index === 0
            ? "Today"
            : date.toLocaleDateString(
                undefined,
                { weekday: "short" }
            );


        const high = firstDefined(
            day,
            [
                "max_temp",
                "temp_max",
                "max",
                "max_temp_c",
                "temperature"
            ]
        );

        const low = firstDefined(
            day,
            [
                "min_temp",
                "temp_min",
                "min",
                "min_temp_c"
            ]
        );

        const description = firstDefined(
            day,
            ["description", "condition", "weather"],
            ""
        );


        const card = document.createElement("article");

        card.className = "forecast-day";

        card.innerHTML = `
            <div class="day-name"></div>
            <div class="day-icon"></div>
            <div class="day-condition"></div>
            <div class="day-temp"></div>
        `;


        card.querySelector(".day-name").textContent =
            label;

        card.querySelector(".day-icon").textContent =
            weatherEmoji(description);

        card.querySelector(".day-condition").textContent =
            description || "Forecast";

        card.querySelector(".day-temp").textContent =
            `${high === null ? "--" : Math.round(Number(high))}° / ${low === null ? "--" : Math.round(Number(low))}°C`;


        grid.appendChild(card);

    });

}



async function getWeather(city) {

    const requestedCity =
        (city || $("cityInput").value).trim();

    if (!requestedCity) {

        setStatus(
            "Please enter a city name.",
            true
        );

        $("cityInput").focus();

        return;

    }


    activeCity = requestedCity;

    setSearching(true);

    setStatus(
        `Getting weather for ${requestedCity}...`
    );


    try {

        const query =
            `?city=${encodeURIComponent(requestedCity)}`;



        const weather = await requestJson(
            `${API.weatherPath}${query}`
        );

        renderCurrentWeather(
            weather,
            requestedCity
        );



        try {

            const forecast = await requestJson(
                `${API.forecastPath}${query}`
            );

            renderForecast(forecast);

        } catch (forecastError) {

            $("forecastGrid").innerHTML = `
                <div class="empty-state">
                    Current weather loaded, but forecast data
                    could not be retrieved.
                </div>
            `;

            console.warn(
                "Forecast request:",
                forecastError
            );

        }


        setStatus(
            `Weather information loaded for ${requestedCity}.`
        );

    } catch (error) {

        setStatus(
            `Could not load weather. Check that the backend is running and API paths match main.py. (${error.message})`,
            true
        );

    } finally {

        setSearching(false);

    }

}



function addMessage(text, sender) {

    const row = document.createElement("div");

    row.className =
        `message ${
            sender === "user"
                ? "user-message"
                : "assistant-message"
        }`;


    const avatar = document.createElement("span");

    avatar.className = "message-avatar";

    avatar.textContent =
        sender === "user"
            ? "You"
            : "✦";


    const body = document.createElement("div");

    body.className = "message-body";


    const paragraph = document.createElement("p");

    paragraph.textContent = text;


    const time = document.createElement("time");

    time.textContent =
        new Date().toLocaleTimeString(
            [],
            {
                hour: "2-digit",
                minute: "2-digit"
            }
        );


    body.append(paragraph, time);

    row.append(avatar, body);


    $("chatMessages").appendChild(row);

    $("chatMessages").scrollTop =
        $("chatMessages").scrollHeight;

}



async function sendMessage(message) {

    const question =
        (message || $("chatInput").value).trim();

    if (!question) {
        return;
    }


    addMessage(question, "user");

    $("chatInput").value = "";


    const sendButton =
        document.querySelector(".send-button");

    sendButton.disabled = true;


    try {

        const result = await requestJson(
            API.chatPath,
            {
                method: "POST",

                body: JSON.stringify({
                    message: question,
                    city: activeCity
                })
            }
        );


        const answer = firstDefined(
            result,
            [
                "response",
                "answer",
                "reply",
                "message"
            ]
        );


        addMessage(
            answer ||
            "The chat service responded, but no answer field was found. Check the response format in main.py.",
            "assistant"
        );


    } catch (error) {

        addMessage(
            `I couldn't reach the AI service. Please check the backend chat route. (${error.message})`,
            "assistant"
        );

    } finally {

        sendButton.disabled = false;

    }

}



searchForm.addEventListener(
    "submit",
    function(event) {

        event.preventDefault();

        getWeather();

    }
);



$("chatForm").addEventListener(
    "submit",
    function(event) {

        event.preventDefault();

        sendMessage();

    }
);


document
    .querySelectorAll(".suggestion")
    .forEach((button) => {

        button.addEventListener(
            "click",
            () => {

                sendMessage(
                    button.textContent
                );

            }
        );

    });



$("menuToggle").addEventListener(
    "click",
    () => {

        const nav =
            document.querySelector(".main-nav");

        const isOpen =
            nav.classList.toggle("open");

        $("menuToggle").setAttribute(
            "aria-expanded",
            String(isOpen)
        );

    }
);


document
    .querySelectorAll(".main-nav a")
    .forEach((link) => {

        link.addEventListener(
            "click",
            () => {

                document
                    .querySelectorAll(".main-nav a")
                    .forEach((item) => {

                        item.classList.remove("active");

                    });


                link.classList.add("active");


                document
                    .querySelector(".main-nav")
                    .classList.remove("open");


                $("menuToggle").setAttribute(
                    "aria-expanded",
                    "false"
                );

            }
        );

    });


/* =================================
   INITIAL WEATHER LOAD
================================= */

getWeather("Nagpur");
