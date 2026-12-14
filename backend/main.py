
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database import init_db
from routes.weather import router as weather_router
from routes.forecast import router as forecast_router
from routes.alerts import router as alerts_router
from routes.chat import router as chat_router
from routes.locations import router as locations_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize the database whenever the backend starts.
    init_db()
    yield


app = FastAPI(
    title="WeatherGPT API",
    description="""
# WeatherGPT Backend API

An AI-powered weather forecasting backend using Open-Meteo.

## Features
- Current weather conditions
- Hourly weather forecast
- Seven-day weather forecast
- Weather alerts and advisories
- Weather question-and-answer endpoint
- Saved locations with SQLite persistence

## Documentation
- Swagger UI: /docs
- ReDoc: /redoc
""",
    version="1.2.0",
    contact={
        "name": "WeatherGPT Development Team",
    },
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https" + "://" + "weathergpt-frontend-vrgk.onrender.com"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



@app.get("/", tags=["System"])
def home():
    return {
        "project": "WeatherGPT",
        "message": "Welcome to WeatherGPT API",
        "status": "running",
        "version": app.version,
    }


@app.get("/health", tags=["System"])
def health_check():
    return {
        "status": "ok",
        "message": "Backend is healthy",
        "database": "initialized",
    }


app.include_router(weather_router)
app.include_router(forecast_router)
app.include_router(alerts_router)
app.include_router(chat_router)
app.include_router(locations_router)
