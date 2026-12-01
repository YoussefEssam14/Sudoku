"""FastAPI application entry point."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import router as sudoku_router

app = FastAPI(
    title="Sudoku CSP Lab",
    description="Sudoku validation, arc consistency, solving, and puzzle generation.",
    version="1.0.0",
)


# Allow requests from the Angular development server.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200", "http://127.0.0.1:4200"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(sudoku_router)