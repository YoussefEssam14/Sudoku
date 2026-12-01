"""Sudoku HTTP endpoints."""

from fastapi import APIRouter, HTTPException
from api.schemas import BoardRequest, GenerateRequest, ValidateCellRequest
from services.sudoku_service import SudokuService

router = APIRouter(prefix="/sudoku", tags=["sudoku"])
service = SudokuService()


def call_service(operation, *args):
    try:
        return operation(*args)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/preset")
def get_preset():
    return call_service(service.preset)


@router.post("/validate")
def validate_board(request: BoardRequest):
    return call_service(service.validate, request.board)


@router.post("/validate-solvable")
def validate_solvable_board(request: BoardRequest):
    return call_service(service.validate_solvable, request.board)


@router.post("/validate-cell")
def validate_cell(request: ValidateCellRequest):
    return call_service(
        service.validate_cell,
        request.board,
        request.row,
        request.col,
        request.value,
    )


@router.post("/solve")
def solve_board(request: BoardRequest):
    return call_service(service.solve, request.board)


@router.post("/arc-consistency")
def run_arc_consistency(request: BoardRequest):
    return call_service(service.arc_consistency, request.board)


@router.post("/arc-consistency/steps")
def run_arc_consistency_steps(request: BoardRequest):
    return call_service(service.arc_consistency_steps, request.board)


@router.post("/generate")
def generate_puzzle(request: GenerateRequest):
    return call_service(service.generate, request.difficulty, request.seed)


@router.get("/benchmark")
def benchmark_difficulties(seed: int | None = None):
    return call_service(service.benchmark, seed)