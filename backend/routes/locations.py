
import sqlite3

from fastapi import APIRouter, HTTPException, Path, status
from pydantic import BaseModel, Field, field_validator

from services.recommendation_service import (
    get_saved_locations,
    add_saved_location,
    delete_saved_location,
)

router = APIRouter(
    prefix="/locations",
    tags=["Saved Locations"],
)


# -------------------------
# Request and response models
# -------------------------

class LocationRequest(BaseModel):
    city: str = Field(
        ...,
        min_length=2,
        max_length=100,
        description="City name, for example Pune",
        examples=["Pune"],
    )

    @field_validator("city")
    @classmethod
    def validate_city(cls, value: str) -> str:
        value = " ".join(value.split())

        if len(value) < 2:
            raise ValueError(
                "City name must contain at least 2 characters."
            )

        if not any(character.isalpha() for character in value):
            raise ValueError("City name must contain letters.")

        return value


class SavedLocation(BaseModel):
    id: str
    city: str
    created_at: str | None = None


class LocationListResponse(BaseModel):
    locations: list[SavedLocation]
    count: int


class LocationCreateResponse(BaseModel):
    message: str
    location: SavedLocation


class LocationDeleteResponse(BaseModel):
    message: str
    id: str


# -------------------------
# GET: List saved locations
# -------------------------

@router.get(
    "",
    response_model=LocationListResponse,
    summary="List saved locations",
)
def list_locations():
    try:
        locations = get_saved_locations()

        return {
            "locations": locations,
            "count": len(locations),
        }

    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve saved locations.",
        ) from exc


# -------------------------
# POST: Save a location
# -------------------------

@router.post(
    "",
    response_model=LocationCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Save a location",
)
def create_location(request: LocationRequest):
    try:
        location = add_saved_location(request.city)

        return {
            "message": "Location saved successfully",
            "location": location,
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc

    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This location is already saved.",
        ) from exc

    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save the location.",
        ) from exc


# -------------------------
# DELETE: Remove a location
# -------------------------

@router.delete(
    "/{location_id}",
    response_model=LocationDeleteResponse,
    summary="Delete a saved location",
)
def remove_location(
    location_id: str = Path(
        ...,
        min_length=1,
        description="ID of the saved location",
    ),
):
    try:
        deleted = delete_saved_location(location_id)

        if not deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved location not found.",
            )

        return {
            "message": "Location deleted successfully",
            "id": location_id,
        }

    except HTTPException:
        raise

    except sqlite3.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete the location.",
        ) from exc
