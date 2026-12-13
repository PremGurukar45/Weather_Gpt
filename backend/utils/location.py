
import httpx
from fastapi import HTTPException


GEOCODING_API_URL = "https://geocoding-api.open-meteo.com/v1/search"
REQUEST_TIMEOUT = 15.0


async def get_coordinates(city: str) -> dict:
    """Find a city's coordinates and location details."""

    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    try:
        async with httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT
        ) as client:
            response = await client.get(
                GEOCODING_API_URL,
                params={
                    "name": city,
                    "count": 5,
                    "language": "en",
                    "format": "json",
                },
            )
            response.raise_for_status()
            data = response.json()

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Location search timed out. Please try again.",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail="The location provider returned an error.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to the location provider.",
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=502,
            detail="The location provider returned invalid data.",
        ) from exc

    results = data.get("results") or []

    if not results:
        raise HTTPException(
            status_code=404,
            detail=f"City not found: {city}",
        )

    # Prefer an exact case-insensitive city-name match when available.
    place = next(
        (
            result
            for result in results
            if result.get("name", "").casefold() == city.casefold()
        ),
        results[0],
    )

    try:
        return {
            "name": place["name"],
            "latitude": place["latitude"],
            "longitude": place["longitude"],
            "country": place.get("country", ""),
            "timezone": place.get("timezone", "UTC"),
        }
    except (KeyError, TypeError) as exc:
        raise HTTPException(
            status_code=502,
            detail="The location provider returned incomplete location data.",
        ) from exc
