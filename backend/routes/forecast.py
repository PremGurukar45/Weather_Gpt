
import httpx

from fastapi import APIRouter, HTTPException, Query

from services.forecast_service import get_forecast


router = APIRouter(
    prefix="/forecast",
    tags=["Forecast"],
)


@router.get("")
async def forecast(
    city: str = Query(
        ...,
        min_length=2,
        max_length=100,
        description="City name, for example Pune",
    ),
    days: int = Query(
        default=7,
        ge=1,
        le=7,
        description="Number of forecast days (1–7)",
    ),
):
    city = city.strip()

    if not city:
        raise HTTPException(
            status_code=400,
            detail="Please provide a city name.",
        )

    try:
        return await get_forecast(city, days)

    except HTTPException:
        # Preserve errors raised by the location or service layer.
        raise

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Forecast request timed out. Please try again.",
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
