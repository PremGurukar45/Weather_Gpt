import os
import json
import logging
import psycopg

from psycopg.types.json import Jsonb

logger = logging.getLogger(__name__)


def get_database_url():
    url = os.getenv("DATABASE_URL")

    if not url:
        raise RuntimeError("DATABASE_URL is not configured")

    return url


def init_weather_cache():
    """Create the persistent weather cache table in Neon."""

    with psycopg.connect(get_database_url()) as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS weather_cache (
                cache_key TEXT PRIMARY KEY,
                city TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                response_json JSONB NOT NULL,
                fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        """)

    logger.info("Persistent weather cache initialized")


def get_persistent_cache(cache_key: str):
    """Retrieve the latest cached weather response."""

    with psycopg.connect(get_database_url()) as connection:
        row = connection.execute(
            """
            SELECT response_json, fetched_at
            FROM weather_cache
            WHERE cache_key = %s
            """,
            (cache_key,),
        ).fetchone()

    if row is None:
        return None

    return {
        "data": row[0],
        "fetched_at": row[1].isoformat(),
    }


def save_persistent_cache(
    cache_key: str,
    city: str,
    endpoint: str,
    data: dict,
):
    """Save or update a successful weather response."""

    with psycopg.connect(get_database_url()) as connection:
        connection.execute(
            """
            INSERT INTO weather_cache (
                cache_key,
                city,
                endpoint,
                response_json,
                fetched_at
            )
            VALUES (%s, %s, %s, %s, NOW())
            ON CONFLICT (cache_key)
            DO UPDATE SET
                city = EXCLUDED.city,
                endpoint = EXCLUDED.endpoint,
                response_json = EXCLUDED.response_json,
                fetched_at = NOW()
            """,
            (cache_key, city, endpoint, Jsonb(data)),
        )