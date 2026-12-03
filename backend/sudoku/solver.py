from __future__ import annotations

import time
from collections import deque
from dataclasses import dataclass, field

from .board import Board, Cell
from .csp import CSP


@dataclass
class AC3Step:
    """One arc revision (Xi, Xj) recorded during AC-3."""

    xi: list[int]
    xj: list[int]
    removed: list[int]
    xi_domain_after: list[int]
    domains_snapshot: list[list[list[int]]] | None = field(default=None)
    contradiction: bool = False


@dataclass
class SolveTraceStep:
    """One step in the animated solve trace."""

    cell: list[int]
    value: int
    type: str  # 'ac3_assign' | 'guess' | 'backtrack'
    # Optional AC-3 arc information for drawing arcs
    xi: list[int] | None = None
    xj: list[int] | None = None


@dataclass
class SolveStats:
    """Timing and search metrics for AC-3 + Backtracking."""

    elapsed_ms: float = 0.0
    backtracks: int = 0
    guesses: int = 0
    ac3_revisions: int = 0
    solved_by_ac3_only: bool = False
    trace: list[SolveTraceStep] = field(default_factory=list)


class SudokuSolver:
    """Solves a Sudoku CSP using AC-3 constraint propagation and MRV backtracking."""

    def solve(self, csp: CSP) -> Board | None:
        solution, _ = self.solve_with_stats(csp, record_trace=False)
        return solution

    def solve_with_stats(
        self,
        csp: CSP,
        record_trace: bool = False,
    ) -> tuple[Board | None, SolveStats]:
        """Solve the CSP and return (solved_board_or_None, stats)."""
        stats = SolveStats()
        start = time.perf_counter()

        if not csp.board.is_valid():
            stats.elapsed_ms = round((time.perf_counter() - start) * 1000, 3)
            return None, stats

        domains = self._copy_domains_fast(csp.copy_domains())
        solved = self._backtrack(csp, domains, stats, depth=0, record_trace=record_trace)
        stats.elapsed_ms = round((time.perf_counter() - start) * 1000, 3)

        if solved:
            stats.solved_by_ac3_only = stats.backtracks == 0 and stats.guesses == 0
            return CSP.domains_to_board(domains), stats

        return None, stats

    def _copy_domains_fast(self, domains: dict[Cell, set[int]]) -> dict[Cell, set[int]]:
        """Fast domain copy using shallow copy of sets (since sets are mutable we need deep copy of sets)."""
        return {cell: values.copy() for cell, values in domains.items()}

    def _backtrack(
        self,
        csp: CSP,
        domains: dict[Cell, set[int]],
        stats: SolveStats | None = None,
        depth: int = 0,
        record_trace: bool = False,
    ) -> bool:
        """Run AC-3 propagation, then recursively branch on the MRV variable."""
        consistent, ac3_steps, revisions = self._ac3(csp, domains, record_steps=record_trace)
        if stats is not None:
            stats.ac3_revisions += revisions
            if record_trace:
                for step in ac3_steps:
                    if step.removed and len(step.xi_domain_after) == 1 and not step.contradiction:
                        stats.trace.append(
                            SolveTraceStep(
                                cell=[step.xi[0], step.xi[1]],
                                value=step.xi_domain_after[0],
                                type="ac3_assign",
                                xi=step.xi,
                                xj=step.xj,
                            )
                        )

        if not consistent:
            return False

        cell = self._select_variable_mrv(domains)
        if cell is None:
            return True

        for value in sorted(domains[cell]):
            new_domains = self._copy_domains_fast(domains)
            new_domains[cell] = {value}

            if stats is not None:
                stats.guesses += 1
                if record_trace:
                    stats.trace.append(
                        SolveTraceStep(
                            cell=[cell[0], cell[1]],
                            value=value,
                            type="guess",
                        )
                    )

            if self._backtrack(csp, new_domains, stats, depth + 1, record_trace):
                domains.clear()
                domains.update(new_domains)
                return True

            if stats is not None:
                stats.backtracks += 1
                if record_trace:
                    stats.trace.append(
                        SolveTraceStep(
                            cell=[cell[0], cell[1]],
                            value=value,
                            type="backtrack",
                        )
                    )

        return False

    @staticmethod
    def _select_variable_mrv(domains: dict[Cell, set[int]]) -> Cell | None:
        """Minimum Remaining Values heuristic: pick unassigned cell with smallest domain."""
        # Optimized: single pass with tracking of best candidate
        best_cell = None
        best_len = 10
        for cell, domain in domains.items():
            l = len(domain)
            if 1 < l < best_len:
                best_len = l
                best_cell = cell
            elif l == 1 and best_cell is None:
                # Early exit if we find a singleton (shouldn't happen in MRV context,
                # but keeps logic consistent)
                best_cell = cell
        return best_cell

    @staticmethod
    def _select_variable_mrv_v2(domains: dict[Cell, set[int]]) -> Cell | None:
        """MRV with early exit when domain becomes empty."""
        unresolved = [cell for cell, domain in domains.items() if len(domain) > 1]
        if not unresolved:
            return None
        return min(unresolved, key=lambda cell: (len(domains[cell]), cell))

    def _ac3(
        self,
        csp: CSP,
        domains: dict[Cell, set[int]],
        record_steps: bool = False,
    ) -> tuple[bool, list[AC3Step], int]:
        """Enforce arc consistency on all binary peer arcs (Xi, Xj).

        Returns (is_consistent, recorded_steps, total_revisions).
        """
        steps: list[AC3Step] = []
        revisions = 0

        if any(not values for values in domains.values()):
            return False, steps, revisions

        # Queue all peer arcs for AC-3 propagation
        queue = deque(
            (cell, peer)
            for cell in csp.variables
            for peer in csp.peers(cell)
        )

        while queue:
            Xi, Xj = queue.popleft()
            revisions += 1
            removed = self._revise(domains, Xi, Xj)

            if not removed:
                continue

            contradiction = len(domains[Xi]) == 0
            if record_steps:
                steps.append(AC3Step(
                    xi=list(Xi),
                    xj=list(Xj),
                    removed=removed,
                    xi_domain_after=sorted(domains[Xi]),
                    domains_snapshot=CSP.domain_grid(domains),
                    contradiction=contradiction,
                ))

            if contradiction:
                return False, steps, revisions

            for Xk in csp.peers(Xi):
                if Xk != Xj:
                    queue.append((Xk, Xi))

        return True, steps, revisions

    @staticmethod
    def _revise(domains: dict[Cell, set[int]], Xi: Cell, Xj: Cell) -> list[int]:
        """Remove values from D(Xi) that have no consistent value in D(Xj).

        Uses optimized logic:
        - If Xj is a singleton {v}, remove v from Xi (peers cannot share values)
        - If Xj has multiple values, no removal needed (peers can have different values)
        """
        removed: list[int] = []

        # If Xj is a singleton, its only value cannot be in Xi
        if len(domains[Xj]) == 1:
            singleton_val = next(iter(domains[Xj]))
            if singleton_val in domains[Xi]:
                domains[Xi].discard(singleton_val)
                removed = [singleton_val]

        return sorted(removed)