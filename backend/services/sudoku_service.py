from __future__ import annotations
from sudoku.board import Board
from sudoku.csp import CSP  
from sudoku.gen import PuzzleGenerator
from sudoku.solver import SudokuSolver

PRESET_PUZZLE = [
    [5, 3, 0, 0, 7, 0, 0, 0, 0],
    [6, 0, 0, 1, 9, 5, 0, 0, 0],
    [0, 9, 8, 0, 0, 0, 0, 6, 0],
    [8, 0, 0, 0, 6, 0, 0, 0, 3],
    [4, 0, 0, 8, 0, 3, 0, 0, 1],
    [7, 0, 0, 0, 2, 0, 0, 0, 6],
    [0, 6, 0, 0, 0, 0, 2, 8, 0],
    [0, 0, 0, 4, 1, 9, 0, 0, 5],
    [0, 0, 0, 0, 8, 0, 0, 7, 9],
]


class SudokuService:

    # --------------------------------------------------
    # Validate
    # --------------------------------------------------

    def validate(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)
        conflicts = board.find_conflicts()

        return {
            "valid": len(conflicts) == 0,
            "conflicts": [
                {
                    "first": list(first),
                    "second": list(second)
                }
                for first, second in conflicts
            ]
        }

    # --------------------------------------------------
    # Solve
    # --------------------------------------------------

    def solve(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)

        if not board.is_valid():
            return {
                "status": "invalid",
                "solution": None
            }

        solver = SudokuSolver()
        solution = solver.solve(CSP(board))

        if solution is None:
            return {
                "status": "unsolvable",
                "solution": None
            }

        return {
            "status": "solved",
            "solution": solution.to_list()
        }

    # --------------------------------------------------
    # Arc Consistency
    # --------------------------------------------------

    def arc_consistency(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)

        if not board.is_valid():
            return {
                "status": "invalid",
                "domains": None
            }

        csp = CSP(board)
        solver = SudokuSolver()

        domains = csp.copy_domains()
        success, _ = solver._ac3(csp, domains)

        return {
            "status": "consistent" if success else "inconsistent",
            "domains": CSP.domain_grid(domains),
            "board": CSP.domains_to_board(domains).to_list()
        }

    # --------------------------------------------------
    # Arc Consistency – step-by-step recording
    # --------------------------------------------------

    def arc_consistency_steps(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)

        if not board.is_valid():
            return {"status": "invalid", "steps": [], "initial_domains": None}

        csp = CSP(board)
        solver = SudokuSolver()

        domains = csp.copy_domains()
        # Pass record_steps=True so every arc revision is captured
        success, steps = solver._ac3(csp, domains, record_steps=True)

        return {
            "status": "consistent" if success else "inconsistent",
            "initial_domains": CSP.domain_grid(csp.copy_domains()),
            "final_domains": CSP.domain_grid(domains),
            "final_board": CSP.domains_to_board(domains).to_list(),
            # Only ship steps that actually removed something — the rest are
            # noise (arc checked, nothing changed). Frontend only needs the
            # meaningful events.
            "steps": [
                {
                    "xi": s.xi,
                    "xj": s.xj,
                    "removed": s.removed,
                    "xi_domain_after": s.xi_domain_after,
                    "domains_snapshot": s.domains_snapshot,
                    "contradiction": s.contradiction,
                }
                for s in steps
                if s.removed  # skip no-op arcs
            ],
        }

    # --------------------------------------------------
    # Validate single cell (interactive bonus)
    # --------------------------------------------------

    def validate_cell(
        self,
        raw_board: list[list[int]],
        row: int,
        col: int,
        value: int,
    ) -> dict:
        """Check whether placing *value* at (row, col) conflicts with the board."""
        board = Board(raw_board)
        if value == 0:
            return {"valid": True, "conflicts": []}

        peers = board.get_peers(row, col)
        conflicts = []
        for r, c in peers:
            if board.value_at(r, c) == value:
                conflicts.append({"first": [row, col], "second": [r, c]})

        return {"valid": len(conflicts) == 0, "conflicts": conflicts}

    # --------------------------------------------------
    # Generate
    # --------------------------------------------------

    def generate(
        self,
        difficulty: str = "medium",
        seed: int | None = None
    ) -> dict:

        puzzle, solution = PuzzleGenerator().generate(difficulty, seed)

        return {
            "difficulty": difficulty,
            "puzzle": puzzle.to_list(),
            "solution": solution.to_list()
        }

    # --------------------------------------------------
    # Preset
    # --------------------------------------------------

    def preset(self) -> list[list[int]]:
        return [row.copy() for row in PRESET_PUZZLE]