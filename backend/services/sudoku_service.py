from __future__ import annotations

import time

from sudoku.board import Board
from sudoku.csp import CSP
from sudoku.gen import PuzzleGenerator
from sudoku.solver import SolveStats, SudokuSolver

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
    """Application service coordinating puzzle generation, validation, AC-3, and solving."""

    def preset(self) -> dict:
        board = Board(PRESET_PUZZLE)
        solution = SudokuSolver().solve(CSP(board))
        return {
            "board": board.to_list(),
            "solution": solution.to_list() if solution else None,
        }

    def generate(self, difficulty: str = "medium", seed: int | None = None) -> dict:
        puzzle, solution = PuzzleGenerator().generate(difficulty, seed)
        return {
            "difficulty": difficulty,
            "puzzle": puzzle.to_list(),
            "solution": solution.to_list(),
        }

    def validate(self, raw_board: list[list[int]]) -> dict:
        conflicts = Board(raw_board).find_conflicts()
        return {
            "valid": len(conflicts) == 0,
            "conflicts": self._format_conflicts(conflicts),
        }

    def validate_cell(
        self,
        raw_board: list[list[int]],
        row: int,
        col: int,
        value: int,
    ) -> dict:
        if value == 0:
            return {"valid": True, "conflicts": []}
        board = Board(raw_board)
        conflicts = [
            {"first": [row, col], "second": [r, c]}
            for r, c in board.get_peers(row, col)
            if board.value_at(r, c) == value
        ]
        return {"valid": len(conflicts) == 0, "conflicts": conflicts}

    def validate_solvable(self, raw_board: list[list[int]]) -> dict:
        """Check rule conflicts and verify solvability via Backtracking."""
        board = Board(raw_board)
        conflicts = board.find_conflicts()
        if conflicts:
            return {
                "valid": False,
                "solvable": False,
                "conflicts": self._format_conflicts(conflicts),
                "elapsed_ms": 0.0,
                "backtracks": 0,
            }
        solution, stats = SudokuSolver().solve_with_stats(CSP(board), record_trace=False)
        return {
            "valid": True,
            "solvable": solution is not None,
            "conflicts": [],
            "elapsed_ms": stats.elapsed_ms,
            "backtracks": stats.backtracks,
        }

    def solve(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)
        if not board.is_valid():
            return self._solve_payload("invalid", None, SolveStats())

        solution, stats = SudokuSolver().solve_with_stats(CSP(board), record_trace=True)
        status = "solved" if solution is not None else "unsolvable"
        return self._solve_payload(status, solution, stats)

    def benchmark(self, seed: int | None = None) -> dict:
        """Generate and solve one puzzle per difficulty to compare solve times."""
        gen = PuzzleGenerator()
        solver = SudokuSolver()
        results = []

        for idx, diff in enumerate(["easy", "medium", "expert", "hard", "extreme"]):
            diff_seed = (seed + idx) if seed is not None else None
            puzzle, _ = gen.generate(diff, diff_seed)
            empty_cells = sum(1 for r, c in puzzle.iter_cells() if puzzle.is_empty(r, c))
            solution, stats = solver.solve_with_stats(CSP(puzzle), record_trace=False)
            results.append({
                "difficulty": diff,
                "empty_cells": empty_cells,
                "solved": solution is not None,
                "elapsed_ms": stats.elapsed_ms,
                "backtracks": stats.backtracks,
                "guesses": stats.guesses,
                "ac3_revisions": stats.ac3_revisions,
                "solved_by_ac3_only": stats.solved_by_ac3_only,
            })

        return {"results": results}

    def arc_consistency(self, raw_board: list[list[int]]) -> dict:
        board = Board(raw_board)
        if not board.is_valid():
            return {"status": "invalid", "domains": None}
        csp = CSP(board)
        domains = csp.copy_domains()
        success, _, _ = SudokuSolver()._ac3(csp, domains)
        return {
            "status": "consistent" if success else "inconsistent",
            "domains": CSP.domain_grid(domains),
            "board": CSP.domains_to_board(domains).to_list(),
        }

    def arc_consistency_steps(self, raw_board: list[list[int]]) -> dict:
        """Run AC-3 and return every pruning step for step-by-step visualization."""
        board = Board(raw_board)
        if not board.is_valid():
            return {"status": "invalid", "steps": [], "initial_domains": None}

        csp = CSP(board)
        initial_domains = CSP.domain_grid(csp.copy_domains())

        if board.is_complete():
            return {
                "status": "already_solved",
                "steps": [],
                "initial_domains": initial_domains,
                "final_domains": initial_domains,
                "final_board": board.to_list(),
            }

        t0 = time.perf_counter()
        domains = csp.copy_domains()
        success, steps, total_revisions = SudokuSolver()._ac3(csp, domains, record_steps=True)
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 3)

        return {
            "status": "consistent" if success else "inconsistent",
            "initial_domains": initial_domains,
            "final_domains": CSP.domain_grid(domains),
            "final_board": CSP.domains_to_board(domains).to_list(),
            "elapsed_ms": elapsed_ms,
            "total_revisions": total_revisions,
            "solved_by_ac3_only": success and all(len(v) == 1 for v in domains.values()),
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
            ],
        }

    @staticmethod
    def _format_conflicts(conflicts) -> list[dict]:
        return [
            {"first": list(first), "second": list(second)}
            for first, second in conflicts
        ]

    @staticmethod
    def _solve_payload(status: str, solution: Board | None, stats: SolveStats) -> dict:
        return {
            "status": status,
            "solution": solution.to_list() if solution is not None else None,
            "elapsed_ms": stats.elapsed_ms,
            "backtracks": stats.backtracks,
            "guesses": stats.guesses,
            "ac3_revisions": stats.ac3_revisions,
            "solved_by_ac3_only": stats.solved_by_ac3_only,
            "trace": stats.trace,
        }
