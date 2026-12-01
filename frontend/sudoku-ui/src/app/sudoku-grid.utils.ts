export function createEmptyGrid(): number[][] {
  return Array.from({ length: 9 }, () => Array(9).fill(0));
}

export function createEmptyMask(): boolean[][] {
  return Array.from({ length: 9 }, () => Array(9).fill(false));
}

export function createEmptyNotes(): number[][][] {
  return Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => []));
}

export function cloneGrid(grid: number[][]): number[][] {
  return grid.map((row) => [...row]);
}

export function cloneNotes(notes: number[][][]): number[][][] {
  return notes.map((row) => row.map((cell) => [...cell]));
}

export function findFirstEmpty(grid: number[][]): [number, number] | null {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0) return [r, c];
    }
  }
  return null;
}

export function clearPeerNotes(
  notes: number[][][],
  row: number,
  col: number,
  digit: number
): number[][][] {
  const next = cloneNotes(notes);
  next[row][col] = [];
  for (let i = 0; i < 9; i++) {
    next[row][i] = next[row][i].filter((x) => x !== digit);
    next[i][col] = next[i][col].filter((x) => x !== digit);
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r++) {
    for (let c = boxCol; c < boxCol + 3; c++) {
      next[r][c] = next[r][c].filter((x) => x !== digit);
    }
  }
  return next;
}

export function findBoardConflicts(
  grid: number[][],
  given: boolean[][],
  knownSolution: number[][] | null,
  checkSolution: boolean
): boolean[][] {
  const conflicts = createEmptyMask();

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const val = grid[r][c];
      if (val === 0) continue;

      let hasConflict = false;
      for (let i = 0; i < 9; i++) {
        if (i !== c && grid[r][i] === val) hasConflict = true;
        if (i !== r && grid[i][c] === val) hasConflict = true;
      }

      const boxRow = Math.floor(r / 3) * 3;
      const boxCol = Math.floor(c / 3) * 3;
      for (let rr = boxRow; rr < boxRow + 3; rr++) {
        for (let cc = boxCol; cc < boxCol + 3; cc++) {
          if ((rr !== r || cc !== c) && grid[rr][cc] === val) {
            hasConflict = true;
          }
        }
      }

      if (checkSolution && knownSolution && !given[r][c] && knownSolution[r][c] !== val) {
        hasConflict = true;
      }

      conflicts[r][c] = hasConflict;
    }
  }

  return conflicts;
}

export function isBoardComplete(grid: number[][], conflicts: boolean[][]): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0 || conflicts[r][c]) return false;
    }
  }
  return true;
}

export function parsePuzzleString(raw: string): number[][] | null {
  const digits = raw.trim().replace(/[^0-9.]/g, '').replace(/\./g, '0');
  if (digits.length !== 81) return null;

  const grid: number[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: number[] = [];
    for (let c = 0; c < 9; c++) {
      row.push(Number(digits[r * 9 + c]));
    }
    grid.push(row);
  }
  return grid;
}
