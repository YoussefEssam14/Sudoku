from __future__ import annotations

from typing import Iterable, TypeAlias


Cell: TypeAlias = tuple[int, int]


class Board:
    SIZE = 9
    EMPTY = 0
    BOX_SIZE = 3
    DIGITS = frozenset(range(1, SIZE + 1))

    def __init__(self, grid: Iterable[Iterable[int]]) -> None:
        rows = [list(row) for row in grid]

        if len(rows) != self.SIZE:
            raise ValueError("Board must have 9 rows.")

        for row in rows:
            if len(row) != self.SIZE:
                raise ValueError("Board must have 9 columns.")

            for value in row:
                self._check_value(value)

        self._grid = rows

    # --------------------------------------------------
    # Construction
    # --------------------------------------------------

    @classmethod
    def empty(cls) -> Board:
        return cls([
            [cls.EMPTY] * cls.SIZE
            for _ in range(cls.SIZE)
        ])

    @classmethod
    def from_rows(cls, rows: Iterable[Iterable[int]]) -> Board:
        return cls(rows)

    # --------------------------------------------------
    # Basic utilities
    # --------------------------------------------------

    def to_list(self) -> list[list[int]]:
        return [row.copy() for row in self._grid]

    def copy(self) -> Board:
        return Board(self._grid)

    def value_at(self, row: int, col: int) -> int:
        self._check_cell(row, col)
        return self._grid[row][col]

    def set_value(self, row: int, col: int, value: int) -> None:
        self._check_cell(row, col)
        self._check_value(value)

        self._grid[row][col] = value

    def is_empty(self, row: int, col: int) -> bool:
        return self.value_at(row, col) == self.EMPTY

    # --------------------------------------------------
    # Validation
    # --------------------------------------------------

    def _check_value(self, value: int) -> None:
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError(f"Value {value} is not an integer.")

        if value not in self.DIGITS and value != self.EMPTY:
            raise ValueError(f"Invalid Sudoku value: {value}")

    def _check_cell(self, row: int, col: int) -> None:
        self._check_index(row, "Row")
        self._check_index(col, "Column")

    def _check_index(self, index: int, name: str) -> None:
        if isinstance(index, bool) or not isinstance(index, int):
            raise ValueError(f"{name} must be an integer.")

        if not 0 <= index < self.SIZE:
            raise ValueError(f"{name} {index} is out of bounds.")

    # --------------------------------------------------
    # Iteration
    # --------------------------------------------------

    def iter_cells(self) -> Iterable[Cell]:
        for row in range(self.SIZE):
            for col in range(self.SIZE):
                yield row, col

    def find_empty(self) -> Cell | None:
        for row, col in self.iter_cells():
            if self._grid[row][col] == self.EMPTY:
                return row, col

        return None

    # --------------------------------------------------
    # Rows, columns, and boxes
    # --------------------------------------------------

    def get_row(self, row: int) -> tuple[int, ...]:
        self._check_index(row, "Row")
        return tuple(self._grid[row])

    def get_col(self, col: int) -> tuple[int, ...]:
        self._check_index(col, "Column")

        return tuple(
            self._grid[row][col]
            for row in range(self.SIZE)
        )

    def get_box(self, row: int, col: int) -> tuple[int, ...]:
        self._check_cell(row, col)

        start_row = (row // self.BOX_SIZE) * self.BOX_SIZE
        start_col = (col // self.BOX_SIZE) * self.BOX_SIZE

        return tuple(
            self._grid[r][c]
            for r in range(start_row, start_row + self.BOX_SIZE)
            for c in range(start_col, start_col + self.BOX_SIZE)
        )

    # --------------------------------------------------
    # Sudoku constraints
    # --------------------------------------------------

    def get_peers(self, row: int, col: int) -> frozenset[Cell]:
        self._check_cell(row, col)

        peers = set()

        # Same row
        for c in range(self.SIZE):
            if c != col:
                peers.add((row, c))

        # Same column
        for r in range(self.SIZE):
            if r != row:
                peers.add((r, col))

        # Same box
        start_row = (row // self.BOX_SIZE) * self.BOX_SIZE
        start_col = (col // self.BOX_SIZE) * self.BOX_SIZE

        for r in range(start_row, start_row + self.BOX_SIZE):
            for c in range(start_col, start_col + self.BOX_SIZE):
                if (r, c) != (row, col):
                    peers.add((r, c))

        return frozenset(peers)

    def candidates_for(self, row: int, col: int) -> frozenset[int]:
        self._check_cell(row, col)

        if not self.is_empty(row, col):
            return frozenset()

        used = {
            self.value_at(r, c)
            for r, c in self.get_peers(row, col)
            if not self.is_empty(r, c)
        }

        return self.DIGITS - used

    # --------------------------------------------------
    # Board validation
    # --------------------------------------------------

    def find_conflicts(self) -> list[tuple[Cell, Cell]]:
        conflicts = set()

        for row, col in self.iter_cells():
            value = self._grid[row][col]

            if value == self.EMPTY:
                continue

            current = (row, col)

            for peer in self.get_peers(row, col):
                r, c = peer

                if self._grid[r][c] == value:
                    conflicts.add(tuple(sorted((current, peer))))

        return sorted(conflicts)

    def is_valid(self) -> bool:
        return not self.find_conflicts()

    def is_complete(self) -> bool:
        for row, col in self.iter_cells():
            if self.is_empty(row, col):
                return False

        return self.is_valid()