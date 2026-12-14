
import logging
from datetime import datetime, timezone, timedelta

import httpx
from fastapi import HTTPException

from utils.location import get_coordinates
from utils.weather_parser import get_weather_description

from services.weather_cache import (
    make_cache_key,
    get_cached,
    set_cached,
)

from services.persistent_weather_cache import (
    get_persistent_cache,
    save_persistent_cache,
)

logger = logging.getLogger(__name__)

WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"

REQUEST_TIMEOUT = 30.0
HOURLY_FORECAST_HOURS = 24
FORECAST_DAYS = 7
CACHE_TTL = 600


def is_cache_fresh(fetched_at: str) -> bool:
    """Check whether persistent cached data is less than 10 minutes old."""

    try:
        saved_time = datetime.fromisoformat(fetched_at)

        if saved_time.tzinfo is None:
            saved_time = saved_time.replace(tzinfo=timezone.utc)

        age = datetime.now(timezone.utc) - saved_time

        return age <= timedelta(seconds=CACHE_TTL)

    except (ValueError, TypeError):
        return False


async def get_weather(city: str) -> dict:
    """Fetch weather with memory cache, Neon persistence and fallback."""

    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    # Step 1: Find city coordinates.
    location = await get_coordinates(city)

    params = {
        "latitude": location["latitude"],
        "longitude": location["longitude"],
        "current": (
            "temperature_2m,"
            "relative_humidity_2m,"
            "apparent_temperature,"
            "precipitation,"
            "weather_code,"
            "wind_speed_10m"
        ),
        "hourly": (
            "temperature_2m,"
            "apparent_temperature,"
            "relative_humidity_2m,"
            "precipitation_probability,"
            "precipitation,"
            "wind_speed_10m,"
            "weather_code"
        ),
        "daily": (
            "weather_code,"
            "temperature_2m_max,"
            "temperature_2m_min,"
            "precipitation_probability_max,"
            "precipitation_sum,"
            "wind_speed_10m_max"
        ),
        "forecast_days": FORECAST_DAYS,
        "timezone": "auto",
    }

    cache_key = make_cache_key(WEATHER_API_URL, params)

    data = None
    cache_info = {
        "is_cached": False,
        "fetched_at": None,
    }

    # Step 2: Check in-memory cache.
    data = await get_cached(cache_key)

    if data is not None:
        cache_info = {
            "is_cached": True,
            "fetched_at": None,
        }

    # Step 3: Check persistent Neon cache.
    persistent_cache = None

    if data is None:
        try:
            persistent_cache = get_persistent_cache(cache_key)
        except Exception:
            logger.exception("Unable to read persistent weather cache")

        if persistent_cache is not None:
            cached_data = persistent_cache["data"]
            fetched_at = persistent_cache["fetched_at"]

            if is_cache_fresh(fetched_at):
                data = cached_data

                cache_info = {
                    "is_cached": True,
                    "fetched_at": fetched_at,
                }

                await set_cached(cache_key, data)

    # Step 4: Request fresh data if no fresh cache exists.
    if data is None:
        try:
            async with httpx.AsyncClient(
                timeout=REQUEST_TIMEOUT,
                follow_redirects=True,
            ) as client:
                response = await client.get(
                    WEATHER_API_URL,
                    params=params,
                )

                response.raise_for_status()
                data = response.json()

            # Save successful response in memory.
            await set_cached(cache_key, data)

            # Save successful response permanently in Neon.
            try:
                save_persistent_cache(
                    cache_key=cache_key,
                    city=city,
                    endpoint="weather",
                    data=data,
                )
            except Exception:
                logger.exception("Unable to save weather data in Neon")

            cache_info = {
                "is_cached": False,
                "fetched_at": datetime.now(timezone.utc).isoformat(),
            }

        except (
            httpx.TimeoutException,
            httpx.HTTPStatusError,
            httpx.RequestError,
            ValueError,
        ) as exc:

            logger.warning(
                "Open-Meteo request failed for %s: %s",
                city,
                str(exc),
            )

            # Step 5: Use old Neon data if the provider fails.
            if persistent_cache is not None:
                data = persistent_cache["data"]

                cache_info = {
                    "is_cached": True,
                    "fetched_at": persistent_cache["fetched_at"],
                }

                logger.warning(
                    "Serving previous cached weather data for %s",
                    city,
                )

            else:
                if isinstance(exc, httpx.TimeoutException):
                    raise HTTPException(
                        status_code=503,
                        detail="Weather request timed out. Please try again.",
                    ) from exc

                if isinstance(exc, httpx.HTTPStatusError):
                    logger.error(
                        "Open-Meteo status: %s | Response: %s",
                        exc.response.status_code,
                        exc.response.text[:1000],
                    )

                    raise HTTPException(
                        status_code=502,
                        detail="The weather provider returned an error.",
                    ) from exc

                if isinstance(exc, httpx.RequestError):
                    raise HTTPException(
                        status_code=503,
                        detail="Unable to connect to the weather provider.",
                    ) from exc

                raise HTTPException(
                    status_code=502,
                    detail="The weather provider returned invalid data.",
                ) from exc

    # Step 6: Read current weather.
    try:
        current = data["current"]
        hourly = data["hourly"]
        daily = data["daily"]

        current_weather = {
            "temperature_c": current["temperature_2m"],
            "feels_like_c": current["apparent_temperature"],
            "humidity_percent": current["relative_humidity_2m"],
            "wind_speed_kmh": current["wind_speed_10m"],
            "precipitation_mm": current["precipitation"],
            "weather_code": current["weather_code"],
            "condition": get_weather_description(
                current["weather_code"]
            ),
            "time": current["time"],
        }

    except (KeyError, TypeError) as exc:
        logger.exception("Incomplete weather data received")

        raise HTTPException(
            status_code=502,
            detail="The weather provider returned incomplete data.",
        ) from exc

    # Step 7: Prepare the next 24 hours.
    hourly_times = hourly.get("time", [])
    hourly_temperatures = hourly.get("temperature_2m", [])
    hourly_feels_like = hourly.get("apparent_temperature", [])
    hourly_humidity = hourly.get("relative_humidity_2m", [])
    hourly_rain_probability = hourly.get(
        "precipitation_probability", []
    )
    hourly_precipitation = hourly.get("precipitation", [])
    hourly_wind = hourly.get("wind_speed_10m", [])
    hourly_codes = hourly.get("weather_code", [])

    current_time = current_weather["time"]

    start_index = next(
        (
            index
            for index, timestamp in enumerate(hourly_times)
            if timestamp >= current_time
        ),
        0,
    )

    hourly_forecast = []

    hourly_length = min(
        len(hourly_times),
        len(hourly_temperatures),
        len(hourly_feels_like),
        len(hourly_humidity),
        len(hourly_rain_probability),
        len(hourly_precipitation),
        len(hourly_wind),
        len(hourly_codes),
    )

    end_index = min(
        start_index + HOURLY_FORECAST_HOURS,
        hourly_length,
    )

    for index in range(start_index, end_index):
        code = hourly_codes[index]

        hourly_forecast.append({
            "time": hourly_times[index],
            "temperature_c": hourly_temperatures[index],
            "feels_like_c": hourly_feels_like[index],
            "humidity_percent": hourly_humidity[index],
            "rain_probability_percent": hourly_rain_probability[index],
            "precipitation_mm": hourly_precipitation[index],
            "wind_speed_kmh": hourly_wind[index],
            "weather_code": code,
            "condition": get_weather_description(code),
        })

    # Step 8: Prepare the seven-day forecast.
    daily_dates = daily.get("time", [])
    daily_codes = daily.get("weather_code", [])
    daily_max = daily.get("temperature_2m_max", [])
    daily_min = daily.get("temperature_2m_min", [])
    daily_rain = daily.get("precipitation_probability_max", [])
    daily_precipitation = daily.get("precipitation_sum", [])
    daily_max_wind = daily.get("wind_speed_10m_max", [])

    daily_length = min(
        len(daily_dates),
        len(daily_codes),
        len(daily_max),
        len(daily_min),
        len(daily_rain),
        len(daily_precipitation),
        len(daily_max_wind),
    )

    daily_forecast = []

    for index in range(daily_length):
        code = daily_codes[index]

        daily_forecast.append({
            "date": daily_dates[index],
            "weather_code": code,
            "condition": get_weather_description(code),
            "max_temperature_c": daily_max[index],
            "min_temperature_c": daily_min[index],
            "rain_probability_percent": daily_rain[index],
            "precipitation_mm": daily_precipitation[index],
            "max_wind_speed_kmh": daily_max_wind[index],
        })

    # Step 9: Return the final response.
    return {
        "location": location,
        "current": current_weather,
        "hourly": hourly_forecast,
        "daily": daily_forecast,
        "source": "Open-Meteo",
        "cache": cache_info,
    }
