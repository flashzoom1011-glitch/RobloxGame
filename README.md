# Paradox Web Prototype

A starter full-stack project for building a simple Paradox-inspired game menu using:

- **Backend:** ASP.NET Core minimal API (.NET 10)
- **Frontend:** React + TypeScript + Vite

## Project structure

- `src/backend` - ASP.NET Core API that returns menu metadata.
- `src/frontend` - React client that renders the menu UI and fetches data from backend.

## Run locally

### 1) Backend

```bash
cd src/backend
dotnet restore
dotnet run --urls http://localhost:5029
```

### 2) Frontend

```bash
cd src/frontend
npm install
npm run dev
```

Then open `http://localhost:5173`.

### Swagger

Once the backend is running, open:

- `http://localhost:5029/swagger`

This project uses Swashbuckle for OpenAPI/Swagger UI in development.

## Implemented in this first step

- Initial API endpoint: `GET /api/menu`
- Initial React menu interface with cards:
  - Enter World
  - Loadout
  - Ranked Preview
- Local fallback UI if backend is offline


## Common issues

- Swagger is served by the backend on **http://localhost:5029/swagger** (not port 5173).
- Do not open `index.html` directly in a browser for the React app. Start Vite with `npm run dev` and open **http://localhost:5173**.
- `http://localhost:5173/swagger` will fail because Swagger belongs to the backend, not the frontend dev server.


### Target framework

- Backend currently targets **.NET 10** (`net10.0`).
- If your machine only has .NET 8 runtime installed, running this project will fail even if restore succeeds.


## Gameplay prototype

- Click **Play** on the menu to launch a browser-based racing mini-sim.
- Controls: **WASD** or **Arrow keys** to accelerate/brake/steer your F1-style car with momentum + drift response. Press **B** or click **Nitrous Burst** for temporary speed boost.
- Use **Simulate Constant Speed** to make both cars loop the track at stable speeds for AI corner-follow testing.
- The NPC follow logic intentionally trails behind; overtaking logic is scaffolded in code and commented out for troubleshooting.
- Racer view now uses a 3D-leaning camera transform and wider road ratio for clearer cornering/tire movement visibility.
- Mouse wheel zoom adjusts camera scale; **Shift + Up/Down** adjusts camera tilt.
- Click **Back to Menu** to return to the main interface.

- Track and racer functionality are now split: track generation/sampling lives in `src/frontend/src/game/track.ts` and racer behavior stays in `RacerGame.tsx`.
- Track world scale is increased by 20x for larger circuit traversal while preserving racecar behavior tuning.
