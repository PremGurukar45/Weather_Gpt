import os
import logging
import httpx

logger = logging.getLogger(__name__)

WEATHERAPI_URL = "https://api.weatherapi.com/v1/forecast.json"
REQUEST_TIMEOUT = 20.0


async def get_weatherapi_data(city: str, days: int = 7) -> dict:
    """Fetch live current weather and forecast from WeatherAPI."""

    api_key = os.getenv("WEATHERAPI_KEY")

    if not api_key:
        raise RuntimeError("WEATHERAPI_KEY is not configured.")

    params = {
        "key": api_key,
        "q": city,
        "days": days,
        "aqi": "no",
        "alerts": "no",
    }

    async with httpx.AsyncClient(
        timeout=REQUEST_TIMEOUT,
        follow_redirects=True,
    ) as client:
        response = await client.get(
            WEATHERAPI_URL,
            params=params,
        )
        response.raise_for_status()
        data = response.json()

    if "error" in data:
        raise RuntimeError(
            data["error"].get("message", "WeatherAPI request failed.")
        )

    return data


def get_location(data: dict) -> dict:
    location = data["location"]

    return {
        "name": location["name"],
        "latitude": location["lat"],
        "longitude": location["lon"],
        "country": location["country"],
        "timezone": location["tz_id"],
    }


def build_weather_response(data: dict) -> dict:
    current = data["current"]
    forecast_days = data["forecast"]["forecastday"]

    condition = current["condition"]
    current_time = current["last_updated"]

    current_weather = {
        "temperature_c": current["temp_c"],
        "feels_like_c": current["feelslike_c"],
        "humidity_percent": current["humidity"],
        "wind_speed_kmh": current["wind_kph"],
        "precipitation_mm": current["precip_mm"],
        "weather_code": condition["code"],
        "condition": condition["text"],
        "time": current_time,
    }

    all_hours = [
        hour
        for day in forecast_days
        for hour in day.get("hour", [])
    ]

    start_index = next(
        (
            index
            for index, hour in enumerate(all_hours)
            if hour["time"] >= current_time
        ),
        0,
    )

    hourly_forecast = []

    for hour in all_hours[start_index:start_index + 24]:
        hourly_condition = hour["condition"]

        hourly_forecast.append({
            "time": hour["time"],
            "temperature_c": hour["temp_c"],
            "feels_like_c": hour["feelslike_c"],
            "humidity_percent": hour["humidity"],
            "rain_probability_percent": hour["chance_of_rain"],
            "precipitation_mm": hour["precip_mm"],
            "wind_speed_kmh": hour["wind_kph"],
            "weather_code": hourly_condition["code"],
            "condition": hourly_condition["text"],
        })

    daily_forecast = []

    for forecast_day in forecast_days:
        day = forecast_day["day"]
        day_condition = day["condition"]

        daily_forecast.append({
            "date": forecast_day["date"],
            "weather_code": day_condition["code"],
            "condition": day_condition["text"],
            "max_temperature_c": day["maxtemp_c"],
            "min_temperature_c": day["mintemp_c"],
            "rain_probability_percent": day["daily_chance_of_rain"],
            "precipitation_mm": day["totalprecip_mm"],
            "max_wind_speed_kmh": day["maxwind_kph"],
        })

    return {
        "location": get_location(data),
        "current": current_weather,
        "hourly": hourly_forecast,
        "daily": daily_forecast,
        "source": "WeatherAPI",
        "cache": {
            "is_cached": False,
            "fetched_at": current_time,
        },
    }


def build_forecast_response(data: dict, days: int = 7) -> dict:
    daily_forecast = []
    hourly_forecast = []

    forecast_days = data["forecast"]["forecastday"][:days]

    for forecast_day in forecast_days:
        day = forecast_day["day"]
        condition = day["condition"]

        daily_forecast.append({
            "date": forecast_day["date"],
            "weather_code": condition["code"],
            "condition": condition["text"],
            "max_temperature_c": day["maxtemp_c"],
            "min_temperature_c": day["mintemp_c"],
            "rain_probability_percent": day["daily_chance_of_rain"],
            "precipitation_mm": day["totalprecip_mm"],
            "max_wind_speed_kmh": day["maxwind_kph"],
        })

        for hour in forecast_day.get("hour", []):
            hourly_condition = hour["condition"]

            hourly_forecast.append({
                "time": hour["time"],
                "temperature_c": hour["temp_c"],
                "feels_like_c": hour["feelslike_c"],
                "humidity_percent": hour["humidity"],
                "rain_probability_percent": hour["chance_of_rain"],
                "precipitation_mm": hour["precip_mm"],
                "wind_speed_kmh": hour["wind_kph"],
                "weather_code": hourly_condition["code"],
                "condition": hourly_condition["text"],
            })

    return {
        "location": get_location(data),
        "forecast_days": len(daily_forecast),
        "daily": daily_forecast,
        "hourly": hourly_forecast,
        "source": "WeatherAPI",
    }
