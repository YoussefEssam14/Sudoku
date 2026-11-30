from __future__ import annotations

from .board import Board, Cell


class CSP:
    def __init__(self, board: Board) -> None:
        self.board = board
        self.domains: dict[Cell, set[int]] = {}

        self._init_domains()

    # --------------------------------------------------
    # Initialization
    # --------------------------------------------------

    def _init_domains(self) -> None:
        for cell in self.variables:
            row, col = cell

            if self.board.is_empty(row, col):
                self.domains[cell] = set(
                    self.board.candidates_for(row, col)
                )
            else:
                value = self.board.value_at(row, col)
                self.domains[cell] = {value}

    # --------------------------------------------------
    # Variables and constraints
    # --------------------------------------------------

    @property
    def variables(self) -> tuple[Cell, ...]:
        return tuple(self.board.iter_cells())

    def peers(self, cell: Cell) -> frozenset[Cell]:
        row, col = cell
        return self.board.get_peers(row, col)

    # --------------------------------------------------
    # Domain utilities
    # --------------------------------------------------

    def copy_domains(self) -> dict[Cell, set[int]]:
        return {
            cell: values.copy()
            for cell, values in self.domains.items()
        }

    @staticmethod
    def domains_to_board(
        domains: dict[Cell, set[int]]
    ) -> Board:
        grid = [
            [Board.EMPTY] * Board.SIZE
            for _ in range(Board.SIZE)
        ]

        for (row, col), values in domains.items():
            if len(values) == 1:
                grid[row][col] = next(iter(values))

        return Board(grid)

    @staticmethod
    def domain_grid(
        domains: dict[Cell, set[int]]
    ) -> list[list[list[int]]]:

        grid = []

        for row in range(Board.SIZE):
            current_row = []

            for col in range(Board.SIZE):
                cell = (row, col)
                current_row.append(sorted(domains[cell]))

            grid.append(current_row)

        return grid