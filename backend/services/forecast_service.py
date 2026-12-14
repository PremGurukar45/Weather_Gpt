
import httpx
from fastapi import HTTPException

from utils.location import get_coordinates
from utils.weather_parser import get_weather_description
from services.weather_cache import make_cache_key, get_cached, set_cached


WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"
REQUEST_TIMEOUT = 20.0
MAX_FORECAST_DAYS = 7


async def get_forecast(city: str, days: int = 7) -> dict:
    """Fetch daily and hourly forecasts from Open-Meteo."""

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
        # Step 1: Find city coordinates.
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

        # Step 2: Check cache before requesting weather data.
        cache_key = make_cache_key(WEATHER_API_URL, params)
        data = await get_cached(cache_key)

        if data is None:
            async with httpx.AsyncClient(
                timeout=REQUEST_TIMEOUT
            ) as client:
                response = await client.get(
                    WEATHER_API_URL,
                    params=params,
                )

                response.raise_for_status()
                data = response.json()

                # Save successful response for 10 minutes.
                await set_cached(cache_key, data)

    except HTTPException:
        raise

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Weather forecast request timed out. Please try again.",
        ) from exc

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail="The weather provider returned an error.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to the weather provider.",
        ) from exc

    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to process the requested location or forecast.",
        ) from exc

    # Step 3: Read forecast data.
    try:
        daily = data["daily"]
        hourly = data["hourly"]

        daily_dates = daily.get("time", [])
        daily_codes = daily.get("weather_code", [])
        max_temps = daily.get("temperature_2m_max", [])
        min_temps = daily.get("temperature_2m_min", [])
        rain_probs = daily.get("precipitation_probability_max", [])
        daily_precipitation = daily.get("precipitation_sum", [])
        max_winds = daily.get("wind_speed_10m_max", [])

        hourly_times = hourly.get("time", [])
        hourly_temps = hourly.get("temperature_2m", [])
        feels_like_temps = hourly.get("apparent_temperature", [])
        hourly_rain_probs = hourly.get(
            "precipitation_probability", []
        )
        hourly_precipitation = hourly.get("precipitation", [])
        hourly_winds = hourly.get("wind_speed_10m", [])
        hourly_codes = hourly.get("weather_code", [])

    except (KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The weather provider returned incomplete forecast data.",
        ) from exc

    # Step 4: Build daily forecast records.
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

    # Step 5: Build hourly forecast records.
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

    # Step 6: Return final forecast.
    return {
        "location": location,
        "forecast_days": len(daily_forecast),
        "daily": daily_forecast,
        "hourly": hourly_forecast,
        "source": "Open-Meteo",
    }
