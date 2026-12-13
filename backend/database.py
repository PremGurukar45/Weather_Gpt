
import sqlite3
from pathlib import Path

DATABASE_PATH = Path(__file__).resolve().parent / "weathergpt.db"


def get_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    with get_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS saved_locations (
                id TEXT PRIMARY KEY,
                city TEXT NOT NULL COLLATE NOCASE UNIQUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)


def fetch_locations():
    with get_connection() as connection:
        rows = connection.execute(
            "SELECT id, city, created_at "
            "FROM saved_locations ORDER BY created_at"
        ).fetchall()

        return [dict(row) for row in rows]


def insert_location(location_id: str, city: str):
    with get_connection() as connection:
        connection.execute(
            "INSERT INTO saved_locations (id, city) VALUES (?, ?)",
            (location_id, city),
        )


def remove_location(location_id: str) -> bool:
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM saved_locations WHERE id = ?",
            (location_id,),
        )

        return cursor.rowcount > 0
