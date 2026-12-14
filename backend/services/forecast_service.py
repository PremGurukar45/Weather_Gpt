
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
REQUEST_TIMEOUT = 20.0
MAX_FORECAST_DAYS = 7
CACHE_TTL = 600


def is_cache_fresh(fetched_at: str) -> bool:
    try:
        saved_time = datetime.fromisoformat(fetched_at)

        if saved_time.tzinfo is None:
            saved_time = saved_time.replace(tzinfo=timezone.utc)

        age = datetime.now(timezone.utc) - saved_time

        return timedelta(0) <= age <= timedelta(seconds=CACHE_TTL)

    except (ValueError, TypeError):
        return False


async def get_forecast(city: str, days: int = 7) -> dict:
    """Fetch forecast using memory cache, Neon cache and provider fallback."""

    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    if not 1 <= days <= MAX_FORECAST_DAYS:
        raise HTTPException(
            status_code=400,
            detail="Forecast days must be between 1 and 7.",
        )

    try:
        location = await get_coordinates(city)

        params = {
            "latitude": location["latitude"],
            "longitude": location["longitude"],
            "daily": (
                "weather_code,"
                "temperature_2m_max,"
                "temperature_2m_min,"
                "precipitation_probability_max,"
                "precipitation_sum,"
                "wind_speed_10m_max"
            ),
            "hourly": (
                "temperature_2m,"
                "apparent_temperature,"
                "precipitation_probability,"
                "precipitation,"
                "wind_speed_10m,"
                "weather_code"
            ),
            "forecast_days": days,
            "timezone": "auto",
        }

        cache_key = make_cache_key(WEATHER_API_URL, params)

        # A 7-day response can also satisfy shorter forecast requests.
        seven_day_params = params.copy()
        seven_day_params["forecast_days"] = MAX_FORECAST_DAYS

        seven_day_cache_key = make_cache_key(
            WEATHER_API_URL,
            seven_day_params,
        )

    except HTTPException:
        raise

    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to process the requested location or forecast.",
        ) from exc

    data = None
    fallback_data = None

    # Step 1: Check the exact in-memory cache.
    data = await get_cached(cache_key)

    # Step 2: If needed, check the 7-day in-memory cache.
    if data is None and days < MAX_FORECAST_DAYS:
        data = await get_cached(seven_day_cache_key)

    # Step 3: Check Neon for the exact cache entry.
    cache_entries = []

    try:
        exact_cache = get_persistent_cache(cache_key)

        if exact_cache is not None:
            cache_entries.append(exact_cache)

    except Exception:
        logger.exception("Unable to read exact forecast cache from Neon")

    # Step 4: Check Neon for a 7-day forecast.
    if days < MAX_FORECAST_DAYS:
        try:
            seven_day_cache = get_persistent_cache(
                seven_day_cache_key
            )

            if seven_day_cache is not None:
                cache_entries.append(seven_day_cache)

        except Exception:
            logger.exception("Unable to read 7-day forecast cache from Neon")

    # Step 5: Prefer fresh cached data.
    for entry in cache_entries:
        cached_data = entry["data"]

        if fallback_data is None:
            fallback_data = cached_data

        if is_cache_fresh(entry["fetched_at"]):
            data = cached_data
            break

    # Step 6: Fetch from provider only if no fresh cache exists.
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

            # Save successful response in Neon.
            try:
                save_persistent_cache(
                    cache_key=cache_key,
                    city=city,
                    endpoint="forecast",
                    data=data,
                )

            except Exception:
                logger.exception("Unable to save forecast cache in Neon")

        except httpx.TimeoutException as exc:
            if fallback_data is not None:
                data = fallback_data
                logger.warning(
                    "Using previous forecast cache after timeout for %s",
                    city,
                )
            else:
                raise HTTPException(
                    status_code=503,
                    detail="Weather forecast request timed out. Please try again.",
                ) from exc

        except httpx.HTTPStatusError as exc:
            logger.warning(
                "Forecast provider returned status %s for %s",
                exc.response.status_code,
                city,
            )

            if fallback_data is not None:
                data = fallback_data
                logger.warning(
                    "Using previous forecast cache for %s",
                    city,
                )
            else:
                raise HTTPException(
                    status_code=502,
                    detail="The weather provider returned an error.",
                ) from exc

        except httpx.RequestError as exc:
            if fallback_data is not None:
                data = fallback_data
                logger.warning(
                    "Using previous forecast cache for %s",
                    city,
                )
            else:
                raise HTTPException(
                    status_code=503,
                    detail="Unable to connect to the weather provider.",
                ) from exc

        except ValueError as exc:
            raise HTTPException(
                status_code=502,
                detail="The weather provider returned invalid forecast data.",
            ) from exc

    # Step 7: Read forecast data.
    try:
        daily = data["daily"]
        hourly = data["hourly"]

        daily_dates = daily.get("time", [])[:days]
        daily_codes = daily.get("weather_code", [])[:days]
        max_temps = daily.get("temperature_2m_max", [])[:days]
        min_temps = daily.get("temperature_2m_min", [])[:days]
        rain_probs = daily.get("precipitation_probability_max", [])[:days]
        daily_precipitation = daily.get("precipitation_sum", [])[:days]
        max_winds = daily.get("wind_speed_10m_max", [])[:days]

        hourly_limit = days * 24

        hourly_times = hourly.get("time", [])[:hourly_limit]
        hourly_temps = hourly.get("temperature_2m", [])[:hourly_limit]
        feels_like_temps = hourly.get("apparent_temperature", [])[:hourly_limit]
        hourly_rain_probs = hourly.get(
            "precipitation_probability", []
        )[:hourly_limit]
        hourly_precipitation = hourly.get(
            "precipitation", []
        )[:hourly_limit]
        hourly_winds = hourly.get(
            "wind_speed_10m", []
        )[:hourly_limit]
        hourly_codes = hourly.get("weather_code", [])[:hourly_limit]

    except (KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The weather provider returned incomplete forecast data.",
        ) from exc

    # Step 8: Build daily forecast.
    daily_forecast = []

    daily_length = min(
        len(daily_dates),
        len(daily_codes),
        len(max_temps),
        len(min_temps),
        len(rain_probs),
        len(daily_precipitation),
        len(max_winds),
    )

    for index in range(daily_length):
        code = daily_codes[index]

        daily_forecast.append({
            "date": daily_dates[index],
            "weather_code": code,
            "condition": get_weather_description(code),
            "max_temperature_c": max_temps[index],
            "min_temperature_c": min_temps[index],
            "rain_probability_percent": rain_probs[index],
            "precipitation_mm": daily_precipitation[index],
            "max_wind_speed_kmh": max_winds[index],
        })

    # Step 9: Build hourly forecast.
    hourly_forecast = []

    hourly_length = min(
        len(hourly_times),
        len(hourly_temps),
        len(feels_like_temps),
        len(hourly_rain_probs),
        len(hourly_precipitation),
        len(hourly_winds),
        len(hourly_codes),
    )

    for index in range(hourly_length):
        code = hourly_codes[index]

        hourly_forecast.append({
            "time": hourly_times[index],
            "temperature_c": hourly_temps[index],
            "feels_like_c": feels_like_temps[index],
            "rain_probability_percent": hourly_rain_probs[index],
            "precipitation_mm": hourly_precipitation[index],
            "wind_speed_kmh": hourly_winds[index],
            "weather_code": code,
            "condition": get_weather_description(code),
        })

    # Step 10: Return forecast.
    return {
        "location": location,
        "forecast_days": len(daily_forecast),
        "daily": daily_forecast,
        "hourly": hourly_forecast,
        "source": "Open-Meteo",
    }
