
import httpx

from fastapi import HTTPException

from utils.location import get_coordinates


WEATHER_API_URL = "https://api.open-meteo.com/v1/forecast"
REQUEST_TIMEOUT = 20.0
FORECAST_HOURS = 24


async def get_weather_alerts(city: str) -> dict:
    """Generate weather advisories from Open-Meteo forecast data."""

    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    try:
        location = await get_coordinates(city)

        params = {
            "latitude": location["latitude"],
            "longitude": location["longitude"],
            "current": (
                "temperature_2m,"
                "precipitation,"
                "wind_speed_10m"
            ),
            "hourly": (
                "precipitation_probability,"
                "precipitation,"
                "wind_speed_10m,"
                "temperature_2m"
            ),
            "forecast_days": 2,
            "timezone": "auto",
        }

        async with httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT
        ) as client:
            response = await client.get(
                WEATHER_API_URL,
                params=params,
            )
            response.raise_for_status()
            data = response.json()

    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Weather service timed out. Please try again later.",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail="Weather provider returned an error.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to the weather service.",
        ) from exc
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to process the location or weather data.",
        ) from exc

    try:
        current = data["current"]
        hourly = data["hourly"]

        temperature = current.get("temperature_2m")
        wind_speed = current.get("wind_speed_10m")
        current_precipitation = current.get("precipitation")

        times = hourly.get("time", [])
        rain_probabilities = hourly.get(
            "precipitation_probability", []
        )
        precipitation = hourly.get("precipitation", [])
        hourly_winds = hourly.get("wind_speed_10m", [])
        hourly_temperatures = hourly.get("temperature_2m", [])

    except (KeyError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Weather provider returned incomplete data.",
        ) from exc

    alerts = []

    # Current temperature advisories.
    if temperature is not None:
        if temperature >= 40:
            alerts.append({
                "type": "high_temperature",
                "severity": "high",
                "message": (
                    "Very high temperature. Stay hydrated and "
                    "avoid prolonged exposure to direct sunlight."
                ),
            })
        elif temperature >= 35:
            alerts.append({
                "type": "high_temperature",
                "severity": "moderate",
                "message": (
                    "High temperature. Drink water and take breaks "
                    "in the shade."
                ),
            })

    # Current wind advisories.
    if wind_speed is not None:
        if wind_speed >= 50:
            alerts.append({
                "type": "strong_wind",
                "severity": "high",
                "message": (
                    "Very strong winds detected. Exercise caution "
                    "outdoors and secure loose objects."
                ),
            })
        elif wind_speed >= 30:
            alerts.append({
                "type": "strong_wind",
                "severity": "moderate",
                "message": (
                    "Elevated wind speeds. Secure loose outdoor objects."
                ),
            })

    # Inspect the next 24 forecast hours.
    forecast_length = min(
        FORECAST_HOURS,
        len(times),
        len(rain_probabilities),
        len(precipitation),
        len(hourly_winds),
        len(hourly_temperatures),
    )

    rain_alert_added = False
    wind_alert_added = False
    heat_alert_added = False

    for index in range(forecast_length):
        forecast_time = times[index]
        rain_probability = rain_probabilities[index]
        rain_amount = precipitation[index]
        forecast_wind = hourly_winds[index]
        forecast_temperature = hourly_temperatures[index]

        # Rain advisories use both probability and expected amount.
        if (
            not rain_alert_added
            and rain_probability is not None
            and rain_amount is not None
            and rain_probability >= 80
        ):
            if rain_amount >= 7.5:
                severity = "high"
                message = (
                    "High rain probability with substantial "
                    "forecast precipitation. Plan travel carefully."
                )
            elif rain_amount >= 2.5:
                severity = "moderate"
                message = (
                    "Rain is likely with measurable precipitation. "
                    "Consider carrying an umbrella."
                )
            else:
                severity = "low"
                message = (
                    "Rain is likely, although the forecast amount "
                    "is relatively low. Consider carrying an umbrella."
                )

            alerts.append({
                "type": "rain_forecast",
                "severity": severity,
                "time": forecast_time,
                "probability_percent": rain_probability,
                "expected_precipitation_mm": rain_amount,
                "message": message,
            })
            rain_alert_added = True

        # Forecast strong-wind advisory.
        if (
            not wind_alert_added
            and forecast_wind is not None
            and forecast_wind >= 50
        ):
            alerts.append({
                "type": "forecast_strong_wind",
                "severity": "high",
                "time": forecast_time,
                "wind_speed_kmh": forecast_wind,
                "message": (
                    "Very strong winds are forecast. "
                    "Exercise caution during outdoor activities."
                ),
            })
            wind_alert_added = True

        # Forecast extreme-heat advisory.
        if (
            not heat_alert_added
            and forecast_temperature is not None
            and forecast_temperature >= 40
        ):
            alerts.append({
                "type": "forecast_extreme_heat",
                "severity": "high",
                "time": forecast_time,
                "temperature_c": forecast_temperature,
                "message": (
                    "Very high temperatures are forecast. "
                    "Stay hydrated and limit prolonged outdoor exposure."
                ),
            })
            heat_alert_added = True

    return {
        "location": location,
        "current_conditions": {
            "temperature_c": temperature,
            "wind_speed_kmh": wind_speed,
            "precipitation_mm": current_precipitation,
        },
        "alerts": alerts,
        "alert_count": len(alerts),
        "source": (
            "Open-Meteo forecast data; "
            "threshold-based weather advisories"
        ),
    }
