import time
import asyncio

CACHE_TTL = 600  # 10 minutes

_cache = {}
_cache_lock = asyncio.Lock()


def make_cache_key(url: str, params: dict) -> tuple:
    return (
        url,
        tuple(sorted((key, str(value)) for key, value in params.items()))
    )


async def get_cached(key):
    async with _cache_lock:
        item = _cache.get(key)

        if item is None:
            return None

        value, saved_at = item

        if time.time() - saved_at > CACHE_TTL:
            del _cache[key]
            return None

        return value


async def set_cached(key, value):
    async with _cache_lock:
        _cache[key] = (value, time.time())
