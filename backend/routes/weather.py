
from fastapi import APIRouter, HTTPException, Query
import httpx

from services.weather_service import get_weather


router = APIRouter(
    prefix="/weather",
    tags=["Weather"],
)


@router.get("")
async def weather(
    city: str = Query(
        ...,
        min_length=2,
        max_length=100,
        description="City name, for example Pune",
    ),
):
    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    try:
        return await get_weather(city)

    except HTTPException:
        # Preserve intentional errors from the service layer.
        raise

    except ValueError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Weather request timed out. Please try again.",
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
