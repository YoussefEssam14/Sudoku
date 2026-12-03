from __future__ import annotations

from typing import Iterable, TypeAlias

Cell: TypeAlias = tuple[int, int]

# Bitmask: bit i (0-indexed) represents value i+1. 9 bits (0x1FF) for values 1-9.
BIT_MASK_ALL = 0x1FF  # 111111111 in binary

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
        # Bitboard internal representation: track used values per row/col/box
        self._row_bits: list[int] = [0] * self.SIZE
        self._col_bits: list[int] = [0] * self.SIZE
        self._box_bits: list[int] = [0] * self.SIZE
        self._update_bitboards_from_grid()

    @classmethod
    def empty(cls) -> Board:
        return cls([
            [cls.EMPTY] * cls.SIZE
            for _ in range(cls.SIZE)
        ])

    @classmethod
    def from_rows(cls, rows: Iterable[Iterable[int]]) -> Board:
        return cls(rows)

    def to_list(self) -> list[list[int]]:
        return [row.copy() for row in self._grid]

    def copy(self) -> Board:
        return Board(self._grid)

    def value_at(self, row: int, col: int) -> int:
        self._check_cell(row, col)
        return self._grid[row][col]

    def set_value(self, row: int, col: int, value: int) -> None:
        """Set a cell value with incremental bitboard update."""
        self._check_cell(row, col)
        self._check_value(value)

        old = self._grid[row][col]
        self._grid[row][col] = value
        self._update_bitboards_after_set(row, col, old, value)

    def is_empty(self, row: int, col: int) -> bool:
        return self.value_at(row, col) == self.EMPTY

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

    def iter_cells(self) -> Iterable[Cell]:
        for row in range(self.SIZE):
            for col in range(self.SIZE):
                yield row, col

    def find_empty(self) -> Cell | None:
        for row, col in self.iter_cells():
            if self._grid[row][col] == self.EMPTY:
                return row, col

        return None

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

    # ----- Bitboard Helpers -----

    def _box_index(self, row: int, col: int) -> int:
        """Return 0..8 for the 3x3 box containing (row, col)."""
        return (row // self.BOX_SIZE) * 3 + (col // self.BOX_SIZE)

    def _update_bitboards_from_grid(self) -> None:
        """Recompute row_bits, col_bits, box_bits from _grid (full recompute)."""
        self._row_bits = [0] * self.SIZE
        self._col_bits = [0] * self.SIZE
        self._box_bits = [0] * self.SIZE
        for r in range(self.SIZE):
            for c in range(self.SIZE):
                v = self._grid[r][c]
                if v != self.EMPTY:
                    bit = 1 << (v - 1)
                    self._row_bits[r] |= bit
                    self._col_bits[c] |= bit
                    self._box_bits[self._box_index(r, c)] |= bit

    def _update_bitboards_after_set(
        self, row: int, col: int, old_value: int, new_value: int
    ) -> None:
        """Incrementally update bitboards after a single cell value change.

        Removes old value bits and adds new value bits to the affected row, column, and box.
        """
        # Remove old value if it was not EMPTY
        if old_value != self.EMPTY:
            old_bit = 1 << (old_value - 1)
            self._row_bits[row] &= ~old_bit
            self._col_bits[col] &= ~old_bit
            self._box_bits[self._box_index(row, col)] &= ~old_bit

        # Add new value if it is not EMPTY
        if new_value != self.EMPTY:
            new_bit = 1 << (new_value - 1)
            self._row_bits[row] |= new_bit
            self._col_bits[col] |= new_bit
            self._box_bits[self._box_index(row, col)] |= new_bit

    # ----- Candidate Computation -----

    def candidates_for(self, row: int, col: int) -> frozenset[int]:
        self._check_cell(row, col)

        if not self.is_empty(row, col):
            return frozenset()

        # Use bitboards to compute candidates
        box = self._box_index(row, col)
        used = self._row_bits[row] | self._col_bits[col] | self._box_bits[box]
        # Available values are bits not in used mask
        available = BIT_MASK_ALL & ~used
        # Convert bits to values
        result: set[int] = set()
        for v in range(1, self.SIZE + 1):
            if available & (1 << (v - 1)):
                result.add(v)
        return frozenset(result)

    # ----- Conflict Detection -----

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