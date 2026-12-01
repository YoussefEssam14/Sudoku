from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field

from .board import Board, Cell
from .csp import CSP


@dataclass
class AC3Step:
    """One arc processed during AC-3."""
    xi: list[int]                                    # [row, col]
    xj: list[int]                                    # [row, col]
    removed: list[int]                               # values removed from Xi (empty if none)
    xi_domain_after: list[int]                       # Xi's domain after revision
    domains_snapshot: list[list[list[int]]] | None = field(default=None)  # full grid snapshot when something changed
    contradiction: bool = False


class SudokuSolver:

    def solve(self, csp: CSP) -> Board | None:
        if not csp.board.is_valid():
            return None

        domains = csp.copy_domains()

        if self._backtrack(csp, domains):
            return CSP.domains_to_board(domains)

        return None

    # --------------------------------------------------
    # Backtracking
    # --------------------------------------------------

    def _backtrack(
        self,
        csp: CSP,
        domains: dict[Cell, set[int]]
    ) -> bool:

        consistent, _ = self._ac3(csp, domains)
        if not consistent:
            return False

        cell = self._select_variable_mrv(domains)

        # All variables are assigned
        if cell is None:
            return True

        for value in sorted(domains[cell]):

            new_domains = self._copy_domains(domains)
            new_domains[cell] = {value}

            if self._backtrack(csp, new_domains):
                domains.clear()
                domains.update(new_domains)
                return True

        return False

    # --------------------------------------------------
    # MRV
    # --------------------------------------------------

    @staticmethod
    def _select_variable_mrv(
        domains: dict[Cell, set[int]]
    ) -> Cell | None:

        unresolved = [
            cell
            for cell, domain in domains.items()
            if len(domain) > 1
        ]

        if not unresolved:
            return None

        return min(
            unresolved,
            key=lambda cell: (len(domains[cell]), cell)
        )

    # --------------------------------------------------
    # AC-3
    # --------------------------------------------------

    def _ac3(
        self,
        csp: CSP,
        domains: dict[Cell, set[int]],
        record_steps: bool = False,
    ) -> tuple[bool, list[AC3Step]]:
        """Run AC-3 on *domains* (mutated in-place).

        Returns (consistent, steps).
        *steps* is always a list; it is populated only when record_steps=True.
        """

        steps: list[AC3Step] = []

        # An empty domain means a contradiction
        for values in domains.values():
            if not values:
                return False, steps

        queue = deque(
            (cell, peer)
            for cell in csp.variables
            for peer in csp.peers(cell)
        )

        while queue:

            Xi, Xj = queue.popleft()
            removed = self._revise(domains, Xi, Xj)

            if record_steps:
                step = AC3Step(
                    xi=list(Xi),
                    xj=list(Xj),
                    removed=removed,
                    xi_domain_after=sorted(domains[Xi]),
                )

            if removed:

                if not domains[Xi]:
                    if record_steps:
                        step.contradiction = True
                        step.domains_snapshot = CSP.domain_grid(domains)
                        steps.append(step)
                    return False, steps

                if record_steps:
                    step.domains_snapshot = CSP.domain_grid(domains)

                for Xk in csp.peers(Xi):
                    if Xk != Xj:
                        queue.append((Xk, Xi))

            if record_steps:
                steps.append(step)

        return True, steps

    # --------------------------------------------------
    # Revise
    # --------------------------------------------------

    @staticmethod
    def _revise(
        domains: dict[Cell, set[int]],
        Xi: Cell,
        Xj: Cell
    ) -> list[int]:
        """Remove values from Xi that have no support in Xj.

        Returns the sorted list of values actually removed (empty if none).
        """

        removed: list[int] = []

        for x in list(domains[Xi]):
            # x has no support in Xj if every value in Xj equals x
            # (meaning Xj can never take a value different from x, so the
            # constraint Xi != Xj would be violated for every assignment)
            if all(x == y for y in domains[Xj]):
                domains[Xi].discard(x)
                removed.append(x)

        return sorted(removed)

    # --------------------------------------------------
    # Copy domains
    # --------------------------------------------------

    @staticmethod
    def _copy_domains(
        domains: dict[Cell, set[int]]
    ) -> dict[Cell, set[int]]:

        return {
            cell: values.copy()
            for cell, values in domains.items()
        }