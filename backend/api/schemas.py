from pydantic import BaseModel, StrictInt
from typing import Literal


class BoardRequest(BaseModel):
    board: list[list[StrictInt]]


class GenerateRequest(BaseModel):
    difficulty: Literal["easy", "medium", "expert", "hard", "extreme"] = "medium"
    seed: int | None = None


class ValidateCellRequest(BaseModel):
    board: list[list[StrictInt]]
    row: int
    col: int
    value: int