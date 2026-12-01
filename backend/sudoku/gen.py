from __future__ import annotations

import random

from .board import Board


class PuzzleGenerator:
    """Generates solvable Sudoku puzzles by filling a board with Backtracking and removing cells."""

    EMPTY_CELLS = {
        "easy": 35,
        "medium": 45,
        "expert": 50,
        "hard": 55,
        "extreme": 60,
    }

    def generate(
        self,
        difficulty: str = "medium",
        seed: int | None = None
    ) -> tuple[Board, Board]:

        if difficulty not in self.EMPTY_CELLS:
            raise ValueError(
                f"Difficulty must be one of {list(self.EMPTY_CELLS.keys())}"
            )

        rng = random.Random(seed)

        solution = Board.empty()

        if not self._fill_board(solution, rng):
            raise RuntimeError("Couldn't generate a solution board!")

        puzzle = solution.copy()

        cells = list(puzzle.iter_cells())
        rng.shuffle(cells)

        empty_count = self.EMPTY_CELLS[difficulty]

        for row, col in cells[:empty_count]:
            puzzle.set_value(row, col, Board.EMPTY)

        return puzzle, solution

    def _fill_board(self, board: Board, rng: random.Random) -> bool:

        cell = board.find_empty()

        if cell is None:
            return True

        row, col = cell

        candidates = list(board.candidates_for(row, col))
        rng.shuffle(candidates)

        for value in candidates:
            board.set_value(row, col, value)

            if self._fill_board(board, rng):
                return True

            board.set_value(row, col, Board.EMPTY)

        return False