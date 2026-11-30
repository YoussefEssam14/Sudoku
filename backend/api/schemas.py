from pydantic import BaseModel, StrictInt
from typing import Literal


class BoardRequest(BaseModel):
    board: list[list[StrictInt]]


class GenerateRequest(BaseModel):
    difficulty: Literal["easy", "medium", "hard", "extreme"] = "medium"
    seed: int | None = None