
import httpx
from fastapi import APIRouter, HTTPException, Query

from services.alert_service import get_weather_alerts

router = APIRouter(
    prefix="/alerts",
    tags=["Weather Alerts"],
)


@router.get("")
async def alerts(city: str = Query(..., min_length=2)):
    try:
        return await get_weather_alerts(city)

    except ValueError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Weather provider is temporarily unavailable",
        )
