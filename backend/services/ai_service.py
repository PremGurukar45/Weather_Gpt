
import re

from fastapi import HTTPException
from services.weather_service import get_weather


RAIN_KEYWORDS = (
    "rain",
    "rainy",
    "umbrella",
    "drizzle",
    "precipitation",
    "shower",
    "wet weather",
)

TEMPERATURE_KEYWORDS = (
    "temperature",
    "hot",
    "heat",
    "cold",
    "cool",
    "feels like",
    "feels-like",
    "degrees",
)

HUMIDITY_KEYWORDS = (
    "humid",
    "humidity",
    "moisture in the air",
    "muggy",
    "sticky weather",
)

WIND_KEYWORDS = (
    "wind",
    "breezy",
    "breeze",
    "gust",
    "windy",
)


def contains_keyword(question: str, keywords: tuple[str, ...]) -> bool:
    """Check for keywords without matching them inside unrelated words."""
    for keyword in keywords:
        pattern = r"(?<!\w)" + re.escape(keyword) + r"(?!\w)"
        if re.search(pattern, question):
            return True
    return False


async def answer_weather_question(
    question: str,
    city: str = "Pune",
) -> dict:
    """Answer a weather question using real weather-service data."""

    question = question.strip()
    city = city.strip()

    if not question:
        raise HTTPException(
            status_code=400,
            detail="Please enter a weather question.",
        )

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    question_lower = " ".join(question.casefold().split())

    try:
        weather = await get_weather(city)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                "Weather data is temporarily unavailable. "
                "Please try again later."
            ),
        ) from exc

    try:
        current = weather["current"]
        hourly = weather.get("hourly", [])

        temperature = current["temperature_c"]
        feels_like = current["feels_like_c"]
        condition = current["condition"]
        humidity = current["humidity_percent"]
        wind = current["wind_speed_kmh"]

    except (KeyError, TypeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The weather service returned incomplete data.",
        ) from exc

    if contains_keyword(question_lower, RAIN_KEYWORDS):
        rainy_hours = [
            hour
            for hour in hourly[:24]
            if (hour.get("rain_probability_percent") or 0) >= 50
        ]

        if rainy_hours:
            first_rain = rainy_hours[0]
            probability = first_rain["rain_probability_percent"]

            answer = (
                f"Rain is possible in {city}. The first forecast hour "
                f"with at least a 50% chance of rain is "
                f"{first_rain['time']}, with a {probability}% probability. "
                "Carrying an umbrella may be a good idea."
            )
        else:
            answer = (
                f"No available forecast hour in the next 24 hours for "
                f"{city} has a rain probability of 50% or higher. "
                "This does not mean rain is impossible."
            )

    elif contains_keyword(question_lower, TEMPERATURE_KEYWORDS):
        answer = (
            f"The current temperature in {city} is {temperature}°C, "
            f"and it feels like {feels_like}°C. "
        )

        if temperature >= 35:
            answer += (
                "It is hot. Stay hydrated and avoid prolonged "
                "exposure to direct sunlight."
            )
        elif temperature <= 10:
            answer += "It is cold, so consider wearing warm clothing."
        else:
            answer += f"Current weather conditions are {condition.lower()}."

    elif contains_keyword(question_lower, HUMIDITY_KEYWORDS):
        answer = f"Current humidity in {city} is {humidity}%."

    elif contains_keyword(question_lower, WIND_KEYWORDS):
        answer = f"Current wind speed in {city} is {wind} km/h."

    else:
        answer = (
            f"In {city}, the current temperature is {temperature}°C "
            f"with {condition.lower()} conditions. It feels like "
            f"{feels_like}°C, humidity is {humidity}%, and wind speed "
            f"is {wind} km/h."
        )

    return {
        "city": city,
        "question": question,
        "answer": answer,
        "weather": current,
        "source": "Open-Meteo",
        "mode": "rule-based",
    }
