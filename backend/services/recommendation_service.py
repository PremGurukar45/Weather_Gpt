
from uuid import uuid4
import sqlite3

from database import fetch_locations, insert_location, remove_location


def get_saved_locations() -> list[dict]:
    return fetch_locations()


def add_saved_location(city: str) -> dict:
    city = city.strip()

    if not city:
        raise ValueError("City name cannot be empty")

    location_id = str(uuid4())

    try:
        insert_location(location_id, city)
    except sqlite3.IntegrityError:
        raise ValueError(f"{city} is already saved")

    return {
        "id": location_id,
        "city": city,
    }


def delete_saved_location(location_id: str) -> bool:
    return remove_location(location_id)
