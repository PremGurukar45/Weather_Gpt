# WeatherGPT

Conversational weather forecasting and alerts, built for a Ministry of Earth Sciences (MoES) software challenge.

- Live app: https://weathergpt-frontend-vrgk.onrender.com
- API docs: https://weathergpt-backend-pkcy.onrender.com/docs
- Health check: https://weathergpt-backend-pkcy.onrender.com/health

The server may take up to a minute to wake after being idle.

## Features

- Current weather, 7-day forecast and weather alerts by city
- Rule-based weather chat
- Voice and typed questions with replies in English, Hindi and Marathi
- "Should I go?" planner, watched plans and advice feedback
- Daily-life scores and heat, rain and air quality information
- Saved locations
- "Weather time machine", which is clearly labelled fiction and is not a forecast

## Tech stack

- Frontend: HTML, CSS, vanilla JavaScript
- Backend: FastAPI (Python)
- Data storage: SQLite and Neon PostgreSQL
- Weather data: Open-Meteo, with WeatherAPI as backup
- Hosting: Render

## Run locally

Create `backend/.env` with `DATABASE_URL` (required) and `WEATHERAPI_KEY` (for the backup provider). Never commit this file.

Backend:

    cd backend
    python3 -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    python -m uvicorn main:app --port 8000

Frontend, in a second terminal:

    python3 -m http.server 5500 --bind 127.0.0.1 --directory frontend

Open http://127.0.0.1:5500. A local page uses the local backend automatically.

## Known limits

- Saved locations are shared by all visitors.
- SQLite data is lost on redeploy without a persistent disk.
- The backup provider gives 3 days; the browser fills the other days from Open-Meteo.
- Chat and voice answers are rule-based, not a free-form AI model.
- Voice input and spoken replies depend on the browser, microphone permission and installed voices.
- There are no automated tests yet.
