import { Component, HostListener, OnDestroy, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SudokuService } from './sudoku.service';
import {
  AC3Step,
  BenchmarkRow,
  Difficulty,
  Mode,
  SolveTraceStep,
} from './sudoku.types';

interface HistoryEntry {
  board: number[][];
  notes: number[][][];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  readonly range9 = Array.from({ length: 9 }, (_, i) => i);
  readonly range3 = [0, 1, 2];
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  readonly difficulties: Difficulty[] = ['easy', 'medium', 'expert', 'hard', 'extreme'];
  mode = signal<Mode>('play');
  difficulty = signal<Difficulty>('medium');
  board = signal<number[][]>(this.emptyGrid());
  given = signal<boolean[][]>(this.emptyMask());
  notes = signal<number[][][]>(this.emptyNotes());
  cellConflict = signal<boolean[][]>(this.emptyMask());
  aiFilled = signal<boolean[][]>(this.emptyMask());
  knownSolution = signal<number[][] | null>(null);
  selectedCell = signal<[number, number] | null>([0, 0]);
  notesMode = signal<boolean>(false);
  mistakes = signal<number>(0);
  paused = signal<boolean>(false);
  elapsedSeconds = signal<number>(0);
  won = signal<boolean>(false);
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private history: HistoryEntry[] = [];
  importText = signal<string>('');
  solvabilityStatus = signal<'idle' | 'valid_solvable' | 'unsolvable' | 'conflict'>('idle');
  solvabilityMsg = signal<string>('');
  solving = signal<boolean>(false);
  solveStats = signal<{
    elapsed_ms: number;
    backtracks: number;
    guesses: number;
    ac3_revisions: number;
    solved_by_ac3_only: boolean;
  } | null>(null);
  private solveAnimTimer: ReturnType<typeof setInterval> | null = null;
  activeSolveCell = signal<[number, number] | null>(null);
  activeSolveType = signal<'ac3_assign' | 'guess' | 'backtrack' | null>(null);
  ac3Steps = signal<AC3Step[]>([]);
  initialDomains = signal<number[][][] | null>(null);
  currentStepIdx = signal<number>(-1);
  ac3Status = signal<'idle' | 'loading' | 'playing' | 'paused' | 'done'>('idle');
  ac3FinalBoard = signal<number[][] | null>(null);
  ac3Msg = signal<string>('');
  ac3ElapsedMs = signal<number | null>(null);
  ac3SolvedOnly = signal<boolean>(false);
  playSpeed = signal<number>(350);
  private playerInterval: ReturnType<typeof setInterval> | null = null;
  benchmarkRows = signal<BenchmarkRow[]>([]);
  benchmarkLoading = signal<boolean>(false);
  statusMsg = signal<string>('');
  statusIsError = signal<boolean>(false);
  loading = signal<boolean>(false);
  formattedTime = computed(() => {
    const total = this.elapsedSeconds();
    const mins = Math.floor(total / 60).toString().padStart(2, '0');
    const secs = (total % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  });

  selectedValue = computed<number>(() => {
    const sel = this.selectedCell();
    if (!sel) return 0;
    return this.board()[sel[0]][sel[1]];
  });

  digitCounts = computed<Record<number, number>>(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    const b = this.board();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const v = b[r][c];
        if (v >= 1 && v <= 9) counts[v]++;
      }
    }
    return counts;
  });

  currentDomains = computed<number[][][] | null>(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    if (idx < 0) return this.initialDomains();
    for (let i = idx; i >= 0; i--) {
      if (steps[i].domains_snapshot) return steps[i].domains_snapshot!;
    }
    return this.initialDomains();
  });

  currentStep = computed<AC3Step | null>(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    return idx >= 0 && idx < steps.length ? steps[idx] : null;
  });

  progressPct = computed(() => {
    const total = this.ac3Steps().length;
    if (total === 0) return 0;
    return Math.round(((this.currentStepIdx() + 1) / total) * 100);
  });

  conflictCount = computed(() => {
    const mask = this.cellConflict();
    let count = 0;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (mask[r][c]) count++;
      }
    }
    return count;
  });

  canUndo = computed(() => this.history.length > 0);

  constructor(private svc: SudokuService) {
    this.loadPreset();
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.stopPlayer();
    this.stopSolveAnim();
  }
  @HostListener('window:keydown', ['$event'])
  onKeyDown(e: KeyboardEvent): void {
    if (this.mode() === 'benchmark') return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.paused() || this.ac3Status() === 'playing' || this.solving()) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      this.undo();
      return;
    }

    if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      this.toggleNotesMode();
      return;
    }

    const sel = this.selectedCell();
    if (!sel) return;
    const [r, c] = sel;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.selectCell(Math.max(0, r - 1), c);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.selectCell(Math.min(8, r + 1), c);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.selectCell(r, Math.max(0, c - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.selectCell(r, Math.min(8, c + 1));
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      this.enterDigit(Number(e.key));
    } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
      e.preventDefault();
      this.eraseSelected();
    }
  }
  setMode(m: Mode): void {
    this.stopPlayer();
    this.stopSolveAnim();
    this.mode.set(m);
    this.resetAC3();
    this.solveStats.set(null);
    this.solvabilityStatus.set('idle');
    this.solvabilityMsg.set('');
    this.clearStatus();

    if (m === 'play') {
      this.loadPreset();
    } else if (m === 'custom') {
      this.stopTimer();
      this.elapsedSeconds.set(0);
      this.mistakes.set(0);
      this.won.set(false);
      this.paused.set(false);
      this.board.set(this.emptyGrid());
      this.given.set(this.emptyMask());
      this.notes.set(this.emptyNotes());
      this.cellConflict.set(this.emptyMask());
      this.aiFilled.set(this.emptyMask());
      this.knownSolution.set(null);
      this.history = [];
      this.selectedCell.set([0, 0]);
    } else if (m === 'benchmark') {
      this.stopTimer();
      if (this.benchmarkRows().length === 0) {
        this.runBenchmark();
      }
    }
  }

  selectDifficulty(d: Difficulty): void {
    this.difficulty.set(d);
    if (this.mode() === 'play') {
      this.newGame(d);
    }
  }
  loadPreset(): void {
    this.resetBeforeLoad();
    this.loading.set(true);
    this.svc.getPreset().subscribe({
      next: (r) => {
        this.applyNewPuzzle(r.board, null);
        this.loading.set(false);
        this.setStatus('Classic preset puzzle loaded.');
        this.startTimer();
      },
      error: () => {
        this.loading.set(false);
        this.setError('Could not reach backend server at http://localhost:8000.');
      },
    });
  }

  newGame(diff?: Difficulty): void {
    const targetDiff = diff ?? this.difficulty();
    this.difficulty.set(targetDiff);
    this.resetBeforeLoad();
    this.loading.set(true);
    this.svc.generate(targetDiff).subscribe({
      next: (r) => {
        this.applyNewPuzzle(r.puzzle, r.solution);
        this.loading.set(false);
        this.setStatus(`New ${targetDiff} puzzle generated via Backtracking.`);
        this.startTimer();
      },
      error: () => {
        this.loading.set(false);
        this.setError('Failed to generate puzzle.');
      },
    });
  }

  private resetBeforeLoad(): void {
    this.stopTimer();
    this.stopPlayer();
    this.stopSolveAnim();
    this.resetAC3();
    this.solveStats.set(null);
    this.won.set(false);
    this.paused.set(false);
    this.mistakes.set(0);
    this.elapsedSeconds.set(0);
    this.history = [];
    this.clearStatus();
  }

  private applyNewPuzzle(puzzle: number[][], solution: number[][] | null): void {
    const grid = puzzle.map((row) => [...row]);
    const givenMask = grid.map((row) => row.map((v) => v !== 0));
    this.board.set(grid);
    this.given.set(givenMask);
    this.notes.set(this.emptyNotes());
    this.cellConflict.set(this.emptyMask());
    this.aiFilled.set(this.emptyMask());
    this.knownSolution.set(solution ? solution.map((r) => [...r]) : null);
    this.selectedCell.set(this.findFirstEmpty(grid) ?? [0, 0]);
  }
  selectCell(row: number, col: number): void {
    this.selectedCell.set([row, col]);
  }

  isSelected(row: number, col: number): boolean {
    const sel = this.selectedCell();
    return sel !== null && sel[0] === row && sel[1] === col;
  }

  isPeerOfSelected(row: number, col: number): boolean {
    const sel = this.selectedCell();
    if (!sel) return false;
    const [sr, sc] = sel;
    if (sr === row && sc === col) return false;
    const sameRow = sr === row;
    const sameCol = sc === col;
    const sameBox =
      Math.floor(sr / 3) === Math.floor(row / 3) &&
      Math.floor(sc / 3) === Math.floor(col / 3);
    return sameRow || sameCol || sameBox;
  }

  isSameDigitAsSelected(row: number, col: number): boolean {
    const v = this.selectedValue();
    if (v === 0) return false;
    return !this.isSelected(row, col) && this.board()[row][col] === v;
  }
  enterDigit(digit: number): void {
    if (this.paused() || this.won() || this.solving()) return;
    if (this.ac3Status() !== 'idle') this.resetAC3();

    const sel = this.selectedCell();
    if (!sel) return;
    const [r, c] = sel;

    if (this.mode() === 'play' && this.given()[r][c]) return;

    this.pushHistory();

    if (this.mode() === 'play' && this.notesMode() && this.board()[r][c] === 0) {
      const nextNotes = this.notes().map((row) => row.map((cell) => [...cell]));
      const cur = nextNotes[r][c];
      if (cur.includes(digit)) {
        nextNotes[r][c] = cur.filter((x) => x !== digit);
      } else {
        nextNotes[r][c] = [...cur, digit].sort((a, b) => a - b);
      }
      this.notes.set(nextNotes);
      return;
    }

    const nextBoard = this.board().map((row) => [...row]);
    nextBoard[r][c] = digit;
    this.board.set(nextBoard);
    const nextNotes = this.notes().map((row) => row.map((cell) => [...cell]));
    nextNotes[r][c] = [];
    for (let i = 0; i < 9; i++) {
      nextNotes[r][i] = nextNotes[r][i].filter((x) => x !== digit);
      nextNotes[i][c] = nextNotes[i][c].filter((x) => x !== digit);
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let rr = br; rr < br + 3; rr++) {
      for (let cc = bc; cc < bc + 3; cc++) {
        nextNotes[rr][cc] = nextNotes[rr][cc].filter((x) => x !== digit);
      }
    }
    this.notes.set(nextNotes);
    const nextAi = this.aiFilled().map((row) => [...row]);
    nextAi[r][c] = false;
    this.aiFilled.set(nextAi);

    if (this.mode() === 'custom') {
      this.solvabilityStatus.set('idle');
      this.solvabilityMsg.set('');
    }
    this.recomputeConflicts(nextBoard, r, c, digit);
  }

  eraseSelected(): void {
    if (this.paused() || this.won() || this.solving()) return;
    if (this.ac3Status() !== 'idle') this.resetAC3();

    const sel = this.selectedCell();
    if (!sel) return;
    const [r, c] = sel;
    if (this.mode() === 'play' && this.given()[r][c]) return;

    const currentVal = this.board()[r][c];
    const currentNotes = this.notes()[r][c];
    if (currentVal === 0 && currentNotes.length === 0) return;

    this.pushHistory();

    const nextBoard = this.board().map((row) => [...row]);
    nextBoard[r][c] = 0;
    this.board.set(nextBoard);

    const nextNotes = this.notes().map((row) => row.map((cell) => [...cell]));
    nextNotes[r][c] = [];
    this.notes.set(nextNotes);

    if (this.mode() === 'custom') {
      this.solvabilityStatus.set('idle');
      this.solvabilityMsg.set('');
    }

    this.recomputeConflicts(nextBoard);
  }

  toggleNotesMode(): void {
    this.notesMode.update((v) => !v);
  }

  undo(): void {
    if (this.paused() || this.won() || this.solving()) return;
    const prev = this.history.pop();
    if (!prev) return;
    this.board.set(prev.board);
    this.notes.set(prev.notes);
    this.recomputeConflicts(prev.board);
  }

  hint(): void {
    if (this.paused() || this.won() || this.solving()) return;
    if (this.ac3Status() !== 'idle') this.resetAC3();

    const applyHint = (sol: number[][]) => {
      const b = this.board();
      let target = this.selectedCell();
      if (!target || b[target[0]][target[1]] !== 0) {
        target = this.findFirstEmpty(b);
      }
      if (!target) {
        this.setStatus('Board is already filled.');
        return;
      }
      const [r, c] = target;
      this.pushHistory();
      const nextBoard = b.map((row) => [...row]);
      nextBoard[r][c] = sol[r][c];
      this.board.set(nextBoard);

      const nextAi = this.aiFilled().map((row) => [...row]);
      nextAi[r][c] = true;
      this.aiFilled.set(nextAi);

      this.selectedCell.set([r, c]);
      this.recomputeConflicts(nextBoard);
      this.setStatus(`Hint placed ${sol[r][c]} at R${r + 1}C${c + 1}.`);
    };

    const cached = this.knownSolution();
    if (cached) {
      applyHint(cached);
      return;
    }

    this.loading.set(true);
    this.svc.solve(this.board()).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.status === 'solved' && res.solution) {
          this.knownSolution.set(res.solution);
          applyHint(res.solution);
        } else {
          this.setError('No valid hint: current board has no solution.');
        }
      },
      error: () => {
        this.loading.set(false);
        this.setError('Backend error while computing hint.');
      },
    });
  }

  private pushHistory(): void {
    this.history.push({
      board: this.board().map((r) => [...r]),
      notes: this.notes().map((r) => r.map((c) => [...c])),
    });
    if (this.history.length > 80) {
      this.history.shift();
    }
  }

  private recomputeConflicts(grid: number[][], editedR?: number, editedC?: number, editedVal?: number): void {
    const conflicts = this.emptyMask();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const val = grid[r][c];
        if (val === 0) continue;
        let hasConflict = false;
        for (let i = 0; i < 9; i++) {
          if (i !== c && grid[r][i] === val) hasConflict = true;
          if (i !== r && grid[i][c] === val) hasConflict = true;
        }
        const br = Math.floor(r / 3) * 3;
        const bc = Math.floor(c / 3) * 3;
        for (let rr = br; rr < br + 3; rr++) {
          for (let cc = bc; cc < bc + 3; cc++) {
            if ((rr !== r || cc !== c) && grid[rr][cc] === val) {
              hasConflict = true;
            }
          }
        }
        const sol = this.knownSolution();
        if (this.mode() === 'play' && sol && !this.given()[r][c] && sol[r][c] !== val) {
          hasConflict = true;
        }

        conflicts[r][c] = hasConflict;
      }
    }
    this.cellConflict.set(conflicts);

    if (
      this.mode() === 'play' &&
      editedR !== undefined &&
      editedC !== undefined &&
      editedVal !== undefined &&
      editedVal !== 0 &&
      conflicts[editedR][editedC]
    ) {
      this.mistakes.update((m) => m + 1);
      this.setError(`Constraint / solution conflict at R${editedR + 1}C${editedC + 1}.`);
    } else if (editedR !== undefined) {
      this.clearStatus();
    }
    if (this.mode() === 'play' && this.isBoardCompleteAndValid(grid, conflicts)) {
      this.won.set(true);
      this.stopTimer();
      this.setStatus('Congratulations! Puzzle solved!');
    }
  }

  private isBoardCompleteAndValid(grid: number[][], conflicts: boolean[][]): boolean {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (grid[r][c] === 0 || conflicts[r][c]) return false;
      }
    }
    return true;
  }
  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      if (!this.paused() && !this.won()) {
        this.elapsedSeconds.update((s) => s + 1);
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  togglePause(): void {
    if (this.won()) return;
    this.paused.update((p) => !p);
  }
  importPuzzle(): void {
    const raw = this.importText().trim();
    const digitsOnly = raw.replace(/[^0-9.]/g, '').replace(/\./g, '0');
    if (digitsOnly.length !== 81) {
      this.setError(`Expected 81 digits (0 or . for empty), got ${digitsOnly.length}.`);
      return;
    }
    const grid: number[][] = [];
    for (let r = 0; r < 9; r++) {
      const row: number[] = [];
      for (let c = 0; c < 9; c++) {
        row.push(Number(digitsOnly[r * 9 + c]));
      }
      grid.push(row);
    }
    this.resetAC3();
    this.solveStats.set(null);
    this.board.set(grid);
    this.given.set(this.emptyMask());
    this.aiFilled.set(this.emptyMask());
    this.notes.set(this.emptyNotes());
    this.recomputeConflicts(grid);
    this.solvabilityStatus.set('idle');
    this.solvabilityMsg.set('');
    this.setStatus('Custom board imported.');
  }

  clearCustomBoard(): void {
    this.resetAC3();
    this.stopSolveAnim();
    this.solveStats.set(null);
    this.board.set(this.emptyGrid());
    this.given.set(this.emptyMask());
    this.notes.set(this.emptyNotes());
    this.cellConflict.set(this.emptyMask());
    this.aiFilled.set(this.emptyMask());
    this.solvabilityStatus.set('idle');
    this.solvabilityMsg.set('');
    this.clearStatus();
  }

  validateCustomSolvable(): void {
    this.loading.set(true);
    this.svc.validateSolvable(this.board()).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (!res.valid) {
          this.solvabilityStatus.set('conflict');
          this.solvabilityMsg.set(
            `Board has ${res.conflicts.length} rule conflict(s). Fix highlighted cells first.`
          );
        } else if (!res.solvable) {
          this.solvabilityStatus.set('unsolvable');
          this.solvabilityMsg.set(
            `No conflicts, but Backtracking proved this board is UNSOLVABLE (${res.elapsed_ms} ms, ${res.backtracks} backtracks).`
          );
        } else {
          this.solvabilityStatus.set('valid_solvable');
          this.solvabilityMsg.set(
            `Valid & Solvable! Verified by Backtracking in ${res.elapsed_ms} ms (${res.backtracks} backtracks).`
          );
        }
      },
      error: () => {
        this.loading.set(false);
        this.setError('Failed to validate board.');
      },
    });
  }
  solveInstant(): void {
    this.runAISolve(false);
  }

  solveAnimated(): void {
    this.runAISolve(true);
  }

  private runAISolve(animate: boolean): void {
    if (this.conflictCount() > 0) {
      this.setError('Resolve red conflicts before running the AI solver.');
      return;
    }
    this.resetAC3();
    this.stopSolveAnim();
    this.loading.set(true);
    const startBoard = this.board().map((r) => [...r]);

    this.svc.solve(startBoard).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.status !== 'solved' || !res.solution) {
          this.setError(
            res.status === 'invalid'
              ? 'Board violates Sudoku constraints.'
              : 'Puzzle is unsolvable by Backtracking.'
          );
          return;
        }

        this.solveStats.set({
          elapsed_ms: res.elapsed_ms,
          backtracks: res.backtracks,
          guesses: res.guesses,
          ac3_revisions: res.ac3_revisions,
          solved_by_ac3_only: res.solved_by_ac3_only,
        });

        if (!animate || res.trace.length === 0) {
          this.applySolvedBoard(startBoard, res.solution);
          this.setStatus(`Solved in ${res.elapsed_ms} ms (${res.backtracks} backtracks).`);
          return;
        }

        this.animateSolveTrace(startBoard, res.solution, res.trace);
      },
      error: () => {
        this.loading.set(false);
        this.setError('AI solver request failed.');
      },
    });
  }

  private animateSolveTrace(
    startBoard: number[][],
    finalSolution: number[][],
    trace: SolveTraceStep[]
  ): void {
    this.solving.set(true);
    const working = startBoard.map((r) => [...r]);
    const aiMask = this.aiFilled().map((r) => [...r]);
    let idx = 0;

    this.setStatus('AI agent solving step-by-step (AC-3 + Backtracking)...');

    this.solveAnimTimer = setInterval(() => {
      if (idx >= trace.length) {
        this.stopSolveAnim();
        this.applySolvedBoard(startBoard, finalSolution);
        this.setStatus(
          `AI agent finished! (${this.solveStats()?.elapsed_ms ?? 0} ms, ${this.solveStats()?.backtracks ?? 0} backtracks)`
        );
        return;
      }

      const step = trace[idx++];
      const [r, c] = step.cell;
      this.activeSolveCell.set([r, c]);
      this.activeSolveType.set(step.type);

      if (step.type === 'backtrack') {
        working[r][c] = 0;
        aiMask[r][c] = false;
      } else {
        working[r][c] = step.value;
        aiMask[r][c] = true;
      }

      this.board.set(working.map((row) => [...row]));
      this.aiFilled.set(aiMask.map((row) => [...row]));
    }, 55);
  }

  private applySolvedBoard(startBoard: number[][], solution: number[][]): void {
    const aiMask = this.emptyMask();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (startBoard[r][c] === 0 && !this.given()[r][c]) {
          aiMask[r][c] = true;
        }
      }
    }
    this.board.set(solution.map((r) => [...r]));
    this.aiFilled.set(aiMask);
    this.notes.set(this.emptyNotes());
    this.cellConflict.set(this.emptyMask());
    this.stopTimer();
  }

  private stopSolveAnim(): void {
    if (this.solveAnimTimer !== null) {
      clearInterval(this.solveAnimTimer);
      this.solveAnimTimer = null;
    }
    this.solving.set(false);
    this.activeSolveCell.set(null);
    this.activeSolveType.set(null);
  }
  runAC3(): void {
    if (this.conflictCount() > 0) {
      this.setError('Fix red conflicts before running Arc Consistency.');
      return;
    }
    this.stopSolveAnim();
    this.stopPlayer();
    this.ac3Status.set('loading');
    this.ac3Msg.set('Running AC-3 arc consistency...');

    this.svc.arcConsistencySteps(this.board()).subscribe({
      next: (res) => {
        if (res.status === 'invalid') {
          this.ac3Status.set('idle');
          this.setError('Board has rule conflicts.');
          return;
        }
        if (res.status === 'already_solved') {
          this.ac3Status.set('done');
          this.initialDomains.set(res.initial_domains);
          this.ac3Steps.set([]);
          this.currentStepIdx.set(-1);
          this.ac3Msg.set('Board is already completely solved: all domains are singletons.');
          return;
        }

        this.initialDomains.set(res.initial_domains);
        this.ac3Steps.set(res.steps);
        this.ac3FinalBoard.set(res.final_board);
        this.ac3ElapsedMs.set(res.elapsed_ms ?? null);
        this.ac3SolvedOnly.set(Boolean(res.solved_by_ac3_only));
        this.currentStepIdx.set(-1);

        if (res.steps.length === 0) {
          this.ac3Status.set('done');
          this.ac3Msg.set(
            'Initial domains are already arc-consistent (no further values pruned by AC-3 alone).'
          );
        } else {
          this.ac3Status.set('playing');
          this.ac3Msg.set(
            `AC-3 recorded ${res.steps.length} pruning revisions in ${res.elapsed_ms ?? 0} ms.`
          );
          this.startPlayerLoop();
        }
      },
      error: () => {
        this.ac3Status.set('idle');
        this.setError('Failed to run AC-3.');
      },
    });
  }

  private startPlayerLoop(): void {
    this.stopPlayer();
    this.playerInterval = setInterval(() => {
      const next = this.currentStepIdx() + 1;
      if (next >= this.ac3Steps().length) {
        this.stopPlayer();
        this.ac3Status.set('done');
        this.finishAC3Message();
        return;
      }
      this.currentStepIdx.set(next);
    }, this.playSpeed());
  }

  private finishAC3Message(): void {
    if (this.ac3SolvedOnly()) {
      this.ac3Msg.set('AC-3 reduced every cell to a singleton: puzzle solved purely by Arc Consistency!');
    } else {
      this.ac3Msg.set(
        'AC-3 fixed point reached. Some cells still have >1 candidate and require Backtracking.'
      );
    }
  }

  toggleAC3Play(): void {
    if (this.ac3Status() === 'playing') {
      this.stopPlayer();
      this.ac3Status.set('paused');
    } else {
      if (this.currentStepIdx() >= this.ac3Steps().length - 1) {
        this.currentStepIdx.set(-1);
      }
      this.ac3Status.set('playing');
      this.startPlayerLoop();
    }
  }

  stepAC3Forward(): void {
    this.stopPlayer();
    const next = Math.min(this.ac3Steps().length - 1, this.currentStepIdx() + 1);
    this.currentStepIdx.set(next);
    if (next >= this.ac3Steps().length - 1) {
      this.ac3Status.set('done');
      this.finishAC3Message();
    } else {
      this.ac3Status.set('paused');
    }
  }

  stepAC3Back(): void {
    this.stopPlayer();
    const prev = Math.max(-1, this.currentStepIdx() - 1);
    this.currentStepIdx.set(prev);
    this.ac3Status.set('paused');
  }

  jumpToAC3Step(idx: number): void {
    this.stopPlayer();
    this.currentStepIdx.set(idx);
    this.ac3Status.set(idx >= this.ac3Steps().length - 1 ? 'done' : 'paused');
  }

  setPlaySpeed(ms: number): void {
    this.playSpeed.set(ms);
    if (this.ac3Status() === 'playing') {
      this.startPlayerLoop();
    }
  }

  applyAC3ToBoard(): void {
    const fb = this.ac3FinalBoard();
    if (!fb) return;
    const cur = this.board();
    const aiMask = this.aiFilled().map((r) => [...r]);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (cur[r][c] === 0 && fb[r][c] !== 0) {
          aiMask[r][c] = true;
        }
      }
    }
    this.board.set(fb.map((r) => [...r]));
    this.aiFilled.set(aiMask);
    this.resetAC3();
    this.setStatus('Applied AC-3 deduced singletons to board.');
  }

  resetAC3(): void {
    this.stopPlayer();
    this.ac3Steps.set([]);
    this.initialDomains.set(null);
    this.currentStepIdx.set(-1);
    this.ac3Status.set('idle');
    this.ac3FinalBoard.set(null);
    this.ac3Msg.set('');
    this.ac3ElapsedMs.set(null);
    this.ac3SolvedOnly.set(false);
  }

  private stopPlayer(): void {
    if (this.playerInterval !== null) {
      clearInterval(this.playerInterval);
      this.playerInterval = null;
    }
  }

  isXi(row: number, col: number): boolean {
    const step = this.currentStep();
    return step !== null && step.xi[0] === row && step.xi[1] === col;
  }

  isXj(row: number, col: number): boolean {
    const step = this.currentStep();
    return step !== null && step.xj[0] === row && step.xj[1] === col;
  }

  domainAt(row: number, col: number): number[] {
    const d = this.currentDomains();
    return d ? d[row][col] : [];
  }

  isRemovedInStep(row: number, col: number, v: number): boolean {
    const step = this.currentStep();
    return (
      step !== null &&
      step.xi[0] === row &&
      step.xi[1] === col &&
      step.removed.includes(v)
    );
  }
  domainDisplayWithRemoved(row: number, col: number): number[] {
    const base = this.domainAt(row, col);
    const step = this.currentStep();
    if (step && step.xi[0] === row && step.xi[1] === col) {
      const merged = new Set([...base, ...step.removed]);
      return Array.from(merged).sort((a, b) => a - b);
    }
    return base;
  }
  runBenchmark(): void {
    this.benchmarkLoading.set(true);
    this.svc.benchmark().subscribe({
      next: (res) => {
        this.benchmarkRows.set(res.results);
        this.benchmarkLoading.set(false);
      },
      error: () => {
        this.benchmarkLoading.set(false);
        this.setError('Failed to run difficulty benchmark.');
      },
    });
  }
  private findFirstEmpty(grid: number[][]): [number, number] | null {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (grid[r][c] === 0) return [r, c];
      }
    }
    return null;
  }

  private emptyGrid(): number[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(0));
  }

  private emptyMask(): boolean[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(false));
  }

  private emptyNotes(): number[][][] {
    return Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => []));
  }

  private setStatus(msg: string): void {
    this.statusMsg.set(msg);
    this.statusIsError.set(false);
  }

  private setError(msg: string): void {
    this.statusMsg.set(msg);
    this.statusIsError.set(true);
  }

  private clearStatus(): void {
    this.statusMsg.set('');
    this.statusIsError.set(false);
  }
}
