from __future__ import annotations

from .board import Board, Cell


class CSP:
    """Constraint Satisfaction Problem model for 9x9 Sudoku.

    Variables: all 81 grid cells (row, col).
    Domains: {value} for pre-filled cells, {1..9} for empty cells.
    Constraints: binary != arcs between peers in the same row, column, or 3x3 box.
    """

    def __init__(self, board: Board) -> None:
        self.board = board
        self.domains: dict[Cell, set[int]] = {}
        self._init_domains()

    def _init_domains(self) -> None:
        for row, col in self.variables:
            if self.board.is_empty(row, col):
                self.domains[(row, col)] = set(Board.DIGITS)
            else:
                self.domains[(row, col)] = {self.board.value_at(row, col)}

    @property
    def variables(self) -> tuple[Cell, ...]:
        return tuple(self.board.iter_cells())

    def peers(self, cell: Cell) -> frozenset[Cell]:
        return self.board.get_peers(cell[0], cell[1])

    def copy_domains(self) -> dict[Cell, set[int]]:
        return {cell: values.copy() for cell, values in self.domains.items()}

    @staticmethod
    def domains_to_board(domains: dict[Cell, set[int]]) -> Board:
        grid = [[Board.EMPTY] * Board.SIZE for _ in range(Board.SIZE)]
        for (row, col), values in domains.items():
            if len(values) == 1:
                grid[row][col] = next(iter(values))
        return Board(grid)

    @staticmethod
    def domain_grid(domains: dict[Cell, set[int]]) -> list[list[list[int]]]:
        return [
            [sorted(domains[(row, col)]) for col in range(Board.SIZE)]
            for row in range(Board.SIZE)
        ]
