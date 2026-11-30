from __future__ import annotations

from collections import deque

from .board import Board, Cell
from .csp import CSP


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

        if not self._ac3(csp, domains):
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
        domains: dict[Cell, set[int]]
    ) -> bool:

        # An empty domain means a contradiction
        for values in domains.values():
            if not values:
                return False

        queue = deque(
            (cell, peer)
            for cell in csp.variables
            for peer in csp.peers(cell)
        )

        while queue:

            Xi, Xj = queue.popleft()

            if self._revise(domains, Xi, Xj):

                if not domains[Xi]:
                    return False

                for Xk in csp.peers(Xi):
                    if Xk != Xj:
                        queue.append((Xk, Xi))

        return True

    # --------------------------------------------------
    # Revise
    # --------------------------------------------------

    @staticmethod
    def _revise(
        domains: dict[Cell, set[int]],
        Xi: Cell,
        Xj: Cell
    ) -> bool:

        revised = False

        for x in domains[Xi].copy():

            # Xi and Xj must have different values
            if not any(x != y for y in domains[Xj]):
                domains[Xi].remove(x)
                revised = True

        return revised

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