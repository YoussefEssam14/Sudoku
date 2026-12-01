import { Component, HostListener, OnDestroy, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SudokuService } from './sudoku.service';
import { Ac3PanelComponent } from './ac3-panel.component';
import { BenchmarkPanelComponent } from './benchmark-panel.component';
import {
  clearPeerNotes,
  cloneGrid,
  cloneNotes,
  createEmptyGrid,
  createEmptyMask,
  createEmptyNotes,
  findBoardConflicts,
  findFirstEmpty,
  isBoardComplete,
  parsePuzzleString,
} from './sudoku-grid.utils';
import { AC3Step, BenchmarkRow, Difficulty, Mode, SolveTraceStep } from './sudoku.types';

interface HistoryEntry {
  board: number[][];
  notes: number[][][];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, Ac3PanelComponent, BenchmarkPanelComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  readonly range9 = Array.from({ length: 9 }, (_, i) => i);
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  readonly difficulties: Difficulty[] = ['easy', 'medium', 'expert', 'hard', 'extreme'];

  mode = signal<Mode>('play');
  difficulty = signal<Difficulty>('medium');

  board = signal<number[][]>(createEmptyGrid());
  given = signal<boolean[][]>(createEmptyMask());
  notes = signal<number[][][]>(createEmptyNotes());
  cellConflict = signal<boolean[][]>(createEmptyMask());
  aiFilled = signal<boolean[][]>(createEmptyMask());
  knownSolution = signal<number[][] | null>(null);

  selectedCell = signal<[number, number] | null>([0, 0]);
  notesMode = signal(false);
  mistakes = signal(0);
  paused = signal(false);
  elapsedSeconds = signal(0);
  won = signal(false);

  importText = signal('');
  solvabilityStatus = signal<'idle' | 'valid_solvable' | 'unsolvable' | 'conflict'>('idle');
  solvabilityMsg = signal('');

  solving = signal(false);
  solveStats = signal<{
    elapsed_ms: number;
    backtracks: number;
    guesses: number;
    ac3_revisions: number;
    solved_by_ac3_only: boolean;
  } | null>(null);
  activeSolveCell = signal<[number, number] | null>(null);
  activeSolveType = signal<'ac3_assign' | 'guess' | 'backtrack' | null>(null);

  ac3Steps = signal<AC3Step[]>([]);
  initialDomains = signal<number[][][] | null>(null);
  currentStepIdx = signal(-1);
  ac3Status = signal<'idle' | 'loading' | 'playing' | 'paused' | 'done'>('idle');
  ac3FinalBoard = signal<number[][] | null>(null);
  ac3Msg = signal('');
  ac3SolvedOnly = signal(false);
  playSpeed = signal(350);

  benchmarkRows = signal<BenchmarkRow[]>([]);
  benchmarkLoading = signal(false);
  statusMsg = signal('');
  statusIsError = signal(false);
  loading = signal(false);

  private timerId: ReturnType<typeof setInterval> | null = null;
  private playerId: ReturnType<typeof setInterval> | null = null;
  private solveAnimId: ReturnType<typeof setInterval> | null = null;
  private history: HistoryEntry[] = [];

  formattedTime = computed(() => {
    const t = this.elapsedSeconds();
    return `${Math.floor(t / 60).toString().padStart(2, '0')}:${(t % 60).toString().padStart(2, '0')}`;
  });

  selectedValue = computed(() => {
    const sel = this.selectedCell();
    return sel ? this.board()[sel[0]][sel[1]] : 0;
  });

  digitCounts = computed(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    for (const row of this.board()) {
      for (const val of row) {
        if (val >= 1 && val <= 9) counts[val]++;
      }
    }
    return counts;
  });

  currentDomains = computed(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    if (idx < 0) return this.initialDomains();
    for (let i = idx; i >= 0; i--) {
      if (steps[i].domains_snapshot) return steps[i].domains_snapshot!;
    }
    return this.initialDomains();
  });

  currentStep = computed(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    return idx >= 0 && idx < steps.length ? steps[idx] : null;
  });

  conflictCount = computed(() =>
    this.cellConflict().flat().filter(Boolean).length
  );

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

    if (e.key === 'ArrowUp') { e.preventDefault(); this.selectCell(Math.max(0, r - 1), c); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); this.selectCell(Math.min(8, r + 1), c); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); this.selectCell(r, Math.max(0, c - 1)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.selectCell(r, Math.min(8, c + 1)); }
    else if (/^[1-9]$/.test(e.key)) { e.preventDefault(); this.enterDigit(Number(e.key)); }
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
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
      this.resetBoardState(createEmptyGrid(), null, false);
    } else if (m === 'benchmark') {
      this.stopTimer();
      if (this.benchmarkRows().length === 0) this.runBenchmark();
    }
  }

  selectDifficulty(d: Difficulty): void {
    this.difficulty.set(d);
    if (this.mode() === 'play') this.newGame(d);
  }

  loadPreset(): void {
    this.resetBeforeLoad();
    this.loading.set(true);
    this.svc.getPreset().subscribe({
      next: (r) => {
        this.resetBoardState(r.board, r.solution, true);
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
    const target = diff ?? this.difficulty();
    this.difficulty.set(target);
    this.resetBeforeLoad();
    this.loading.set(true);
    this.svc.generate(target).subscribe({
      next: (r) => {
        this.resetBoardState(r.puzzle, r.solution, true);
        this.loading.set(false);
        this.setStatus(`New ${target} puzzle generated via Backtracking.`);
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
    this.clearStatus();
  }

  private resetBoardState(puzzle: number[][], solution: number[][] | null, lockGivens: boolean): void {
    this.stopTimer();
    const grid = cloneGrid(puzzle);
    this.board.set(grid);
    this.given.set(lockGivens ? grid.map((row) => row.map((v) => v !== 0)) : createEmptyMask());
    this.notes.set(createEmptyNotes());
    this.cellConflict.set(createEmptyMask());
    this.aiFilled.set(createEmptyMask());
    this.knownSolution.set(solution ? cloneGrid(solution) : null);
    this.mistakes.set(0);
    this.elapsedSeconds.set(0);
    this.won.set(false);
    this.paused.set(false);
    this.history = [];
    this.selectedCell.set(findFirstEmpty(grid) ?? [0, 0]);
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
    return (
      sr === row ||
      sc === col ||
      (Math.floor(sr / 3) === Math.floor(row / 3) && Math.floor(sc / 3) === Math.floor(col / 3))
    );
  }

  isSameDigitAsSelected(row: number, col: number): boolean {
    const v = this.selectedValue();
    return v !== 0 && !this.isSelected(row, col) && this.board()[row][col] === v;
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
      const nextNotes = cloneNotes(this.notes());
      const cur = nextNotes[r][c];
      nextNotes[r][c] = cur.includes(digit)
        ? cur.filter((x) => x !== digit)
        : [...cur, digit].sort((a, b) => a - b);
      this.notes.set(nextNotes);
      return;
    }

    const nextBoard = cloneGrid(this.board());
    nextBoard[r][c] = digit;
    this.board.set(nextBoard);
    this.notes.set(clearPeerNotes(this.notes(), r, c, digit));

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
    if (this.board()[r][c] === 0 && this.notes()[r][c].length === 0) return;

    this.pushHistory();
    const nextBoard = cloneGrid(this.board());
    nextBoard[r][c] = 0;
    this.board.set(nextBoard);

    const nextNotes = cloneNotes(this.notes());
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
      if (!target || b[target[0]][target[1]] !== 0) target = findFirstEmpty(b);
      if (!target) {
        this.setStatus('Board is already filled.');
        return;
      }
      const [r, c] = target;
      this.pushHistory();
      const nextBoard = cloneGrid(b);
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
    this.history.push({ board: cloneGrid(this.board()), notes: cloneNotes(this.notes()) });
    if (this.history.length > 80) this.history.shift();
  }

  private recomputeConflicts(grid: number[][], r?: number, c?: number, val?: number): void {
    const conflicts = findBoardConflicts(grid, this.given(), this.knownSolution(), this.mode() === 'play');
    this.cellConflict.set(conflicts);

    if (this.mode() === 'play' && r !== undefined && c !== undefined && val && conflicts[r][c]) {
      this.mistakes.update((m) => m + 1);
      this.setError(`Constraint / solution conflict at R${r + 1}C${c + 1}.`);
    } else if (r !== undefined) {
      this.clearStatus();
    }

    if (this.mode() === 'play' && isBoardComplete(grid, conflicts)) {
      this.won.set(true);
      this.stopTimer();
      this.setStatus('Congratulations! Puzzle solved!');
    }
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerId = setInterval(() => {
      if (!this.paused() && !this.won()) this.elapsedSeconds.update((s) => s + 1);
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  togglePause(): void {
    if (!this.won()) this.paused.update((p) => !p);
  }

  importPuzzle(): void {
    const grid = parsePuzzleString(this.importText());
    if (!grid) {
      this.setError('Expected 81 digits (0 or . for empty).');
      return;
    }
    this.resetAC3();
    this.solveStats.set(null);
    this.resetBoardState(grid, null, false);
    this.recomputeConflicts(grid);
    this.solvabilityStatus.set('idle');
    this.solvabilityMsg.set('');
    this.setStatus('Custom board imported.');
  }

  clearCustomBoard(): void {
    this.resetAC3();
    this.stopSolveAnim();
    this.solveStats.set(null);
    this.resetBoardState(createEmptyGrid(), null, false);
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
          this.solvabilityMsg.set(`Board has ${res.conflicts.length} rule conflict(s). Fix highlighted cells first.`);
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

  solveInstant(): void { this.runAISolve(false); }
  solveAnimated(): void { this.runAISolve(true); }

  private runAISolve(animate: boolean): void {
    if (this.conflictCount() > 0) {
      this.setError('Resolve red conflicts before running the AI solver.');
      return;
    }
    this.resetAC3();
    this.stopSolveAnim();
    this.loading.set(true);
    const startBoard = cloneGrid(this.board());

    this.svc.solve(startBoard).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.status !== 'solved' || !res.solution) {
          this.setError(
            res.status === 'invalid' ? 'Board violates Sudoku constraints.' : 'Puzzle is unsolvable by Backtracking.'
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
        } else {
          this.animateSolveTrace(startBoard, res.solution, res.trace);
        }
      },
      error: () => {
        this.loading.set(false);
        this.setError('AI solver request failed.');
      },
    });
  }

  private animateSolveTrace(startBoard: number[][], finalSolution: number[][], trace: SolveTraceStep[]): void {
    this.solving.set(true);
    const working = cloneGrid(startBoard);
    const aiMask = this.aiFilled().map((r) => [...r]);
    let idx = 0;
    this.setStatus('AI agent solving step-by-step (AC-3 + Backtracking)...');

    this.solveAnimId = setInterval(() => {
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
      working[r][c] = step.type === 'backtrack' ? 0 : step.value;
      aiMask[r][c] = step.type !== 'backtrack';
      this.board.set(cloneGrid(working));
      this.aiFilled.set(aiMask.map((row) => [...row]));
    }, 45);
  }

  private applySolvedBoard(startBoard: number[][], solution: number[][]): void {
    const aiMask = createEmptyMask();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (startBoard[r][c] === 0 && !this.given()[r][c]) aiMask[r][c] = true;
      }
    }
    this.board.set(cloneGrid(solution));
    this.aiFilled.set(aiMask);
    this.notes.set(createEmptyNotes());
    this.cellConflict.set(createEmptyMask());
    this.stopTimer();
  }

  private stopSolveAnim(): void {
    if (this.solveAnimId !== null) {
      clearInterval(this.solveAnimId);
      this.solveAnimId = null;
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
        this.ac3SolvedOnly.set(Boolean(res.solved_by_ac3_only));
        this.currentStepIdx.set(-1);

        if (res.steps.length === 0) {
          this.ac3Status.set('done');
          this.ac3Msg.set('Domains are already arc-consistent.');
        } else {
          this.ac3Status.set('playing');
          this.ac3Msg.set(`AC-3 recorded ${res.steps.length} pruning revisions in ${res.elapsed_ms ?? 0} ms.`);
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
    this.playerId = setInterval(() => {
      const next = this.currentStepIdx() + 1;
      if (next >= this.ac3Steps().length) {
        this.stopPlayer();
        this.ac3Status.set('done');
        this.ac3Msg.set(
          this.ac3SolvedOnly()
            ? 'AC-3 reduced every cell to a singleton: puzzle solved purely by Arc Consistency!'
            : 'AC-3 fixed point reached. Remaining multi-value cells require Backtracking.'
        );
        return;
      }
      this.currentStepIdx.set(next);
    }, this.playSpeed());
  }

  toggleAC3Play(): void {
    if (this.ac3Status() === 'playing') {
      this.stopPlayer();
      this.ac3Status.set('paused');
    } else {
      if (this.currentStepIdx() >= this.ac3Steps().length - 1) this.currentStepIdx.set(-1);
      this.ac3Status.set('playing');
      this.startPlayerLoop();
    }
  }

  stepAC3Forward(): void {
    this.stopPlayer();
    const next = Math.min(this.ac3Steps().length - 1, this.currentStepIdx() + 1);
    this.currentStepIdx.set(next);
    this.ac3Status.set(next >= this.ac3Steps().length - 1 ? 'done' : 'paused');
  }

  stepAC3Back(): void {
    this.stopPlayer();
    this.currentStepIdx.set(Math.max(-1, this.currentStepIdx() - 1));
    this.ac3Status.set('paused');
  }

  jumpToAC3Step(idx: number): void {
    this.stopPlayer();
    this.currentStepIdx.set(idx);
    this.ac3Status.set(idx >= this.ac3Steps().length - 1 ? 'done' : 'paused');
  }

  setPlaySpeed(ms: number): void {
    this.playSpeed.set(ms);
    if (this.ac3Status() === 'playing') this.startPlayerLoop();
  }

  applyAC3ToBoard(): void {
    const fb = this.ac3FinalBoard();
    if (!fb) return;
    const cur = this.board();
    const aiMask = this.aiFilled().map((r) => [...r]);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (cur[r][c] === 0 && fb[r][c] !== 0) aiMask[r][c] = true;
      }
    }
    this.board.set(cloneGrid(fb));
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
    this.ac3SolvedOnly.set(false);
  }

  private stopPlayer(): void {
    if (this.playerId !== null) {
      clearInterval(this.playerId);
      this.playerId = null;
    }
  }

  isXi(row: number, col: number): boolean {
    const st = this.currentStep();
    return st !== null && st.xi[0] === row && st.xi[1] === col;
  }

  isXj(row: number, col: number): boolean {
    const st = this.currentStep();
    return st !== null && st.xj[0] === row && st.xj[1] === col;
  }

  domainAt(row: number, col: number): number[] {
    const d = this.currentDomains();
    return d ? d[row][col] : [];
  }

  isRemovedInStep(row: number, col: number, v: number): boolean {
    const st = this.currentStep();
    return st !== null && st.xi[0] === row && st.xi[1] === col && st.removed.includes(v);
  }

  domainDisplayWithRemoved(row: number, col: number): number[] {
    const base = this.domainAt(row, col);
    const st = this.currentStep();
    if (st && st.xi[0] === row && st.xi[1] === col) {
      return Array.from(new Set([...base, ...st.removed])).sort((a, b) => a - b);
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
