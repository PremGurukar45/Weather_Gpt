
import httpx

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

from services.ai_service import answer_weather_question


router = APIRouter(
    prefix="/chat",
    tags=["WeatherGPT Chat"],
)


class ChatRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=2,
        max_length=500,
        description="Ask a question about the weather",
    )
    city: str = Field(
        default="Pune",
        min_length=2,
        max_length=100,
        description="City for the weather question",
    )

    @field_validator("question", "city")
    @classmethod
    def trim_text(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("This field cannot be empty.")

        return value


@router.post("")
async def chat(request: ChatRequest):
    try:
        return await answer_weather_question(
            question=request.question,
            city=request.city,
        )

    except HTTPException:
        # Preserve intentional errors from the AI/weather service.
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
