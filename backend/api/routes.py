"""Sudoku HTTP endpoints."""

from fastapi import APIRouter, HTTPException
from api.schemas import BoardRequest, GenerateRequest
from services.sudoku_service import SudokuService
router = APIRouter(prefix="/sudoku", tags=["sudoku"])
service = SudokuService()


def call_service(operation, *args):
    try:
        return operation(*args)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc)
        ) from exc


@router.get("/preset")
def get_preset():
    return {"board": service.preset()}


@router.post("/validate")
def validate_board(request: BoardRequest):
    return call_service(service.validate, request.board)


@router.post("/solve")
def solve_board(request: BoardRequest):
    return call_service(service.solve, request.board)


@router.post("/arc-consistency")
def run_arc_consistency(request: BoardRequest):
    return call_service(service.arc_consistency, request.board)


@router.post("/generate")
def generate_puzzle(request: GenerateRequest):
    return call_service(
        service.generate,
        request.difficulty,
        request.seed
    )