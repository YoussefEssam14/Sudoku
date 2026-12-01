import { Component, OnDestroy, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SudokuService } from './sudoku.service';
import { AC3Step, Difficulty, Mode } from './sudoku.types';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {

  // ── mode ──────────────────────────────────────────────────────────────────
  mode = signal<Mode>('preset');

  // ── board state ───────────────────────────────────────────────────────────
  // Raw puzzle: board[r][c] === 0 means empty.
  board = signal<number[][]>(this.emptyGrid());
  // Cells that came from the puzzle and must not be edited.
  given = signal<boolean[][]>(this.emptyMask());
  // Conflict flag per cell, set by the interactive validator.
  cellConflict = signal<boolean[][]>(this.emptyMask());
  // Backtracking solution overlay — null when not yet solved.
  solution = signal<number[][] | null>(null);

  // ── generate controls ─────────────────────────────────────────────────────
  difficulty = signal<Difficulty>('medium');
  readonly difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'extreme'];

  // ── ac3 player ────────────────────────────────────────────────────────────
  ac3Steps = signal<AC3Step[]>([]);
  initialDomains = signal<number[][][] | null>(null);
  currentStepIdx = signal<number>(-1);  // -1 = before first step
  ac3Status = signal<'idle' | 'loading' | 'playing' | 'done'>('idle');
  ac3FinalBoard = signal<number[][] | null>(null);
  ac3Msg = signal<string>('');         // panel-level message, separate from statusMsg
  playerInterval: ReturnType<typeof setInterval> | null = null;
  playSpeed = signal<number>(600);

  // The domain grid to display: snapshot of the most recent step that changed
  // something, falling back to the initial domains before any step.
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

  // ── ui status (toolbar, not AC-3 panel) ───────────────────────────────────
  statusMsg = signal<string>('');
  statusIsError = signal<boolean>(false);
  loading = signal<boolean>(false);

  // ── range helper ──────────────────────────────────────────────────────────
  readonly range9 = Array.from({ length: 9 }, (_, i) => i);

  constructor(private svc: SudokuService) {
    this.loadPreset();
  }

  // ── mode switch ───────────────────────────────────────────────────────────

  setMode(m: Mode) {
    this.stopPlayer();
    this.mode.set(m);
    this.resetAC3();
    this.solution.set(null);
    this.clearStatus();
    if (m === 'preset') {
      this.loadPreset();
    } else {
      this.board.set(this.emptyGrid());
      this.given.set(this.emptyMask());
      this.cellConflict.set(this.emptyMask());
    }
  }

  // ── preset / generate ─────────────────────────────────────────────────────

  loadPreset() {
    this.loading.set(true);
    this.svc.getPreset().subscribe({
      next: (r) => {
        this.applyPuzzle(r.board);
        this.loading.set(false);
        this.setStatus('Preset puzzle loaded.');
      },
      error: () => { this.loading.set(false); this.setError('Could not reach the backend.'); }
    });
  }

  generate() {
    this.resetAll();
    this.loading.set(true);
    this.svc.generate(this.difficulty()).subscribe({
      next: (r) => {
        this.applyPuzzle(r.puzzle);
        this.loading.set(false);
        this.setStatus(`Generated ${r.difficulty} puzzle.`);
      },
      error: () => { this.loading.set(false); this.setError('Generation failed.'); }
    });
  }

  // ── interactive (custom mode) ─────────────────────────────────────────────

  onCellInput(row: number, col: number, event: Event) {
    const raw = (event.target as HTMLInputElement).value;
    const v = parseInt(raw, 10);
    const value = isNaN(v) || v < 1 || v > 9 ? 0 : v;

    const b = this.board().map(r => [...r]);
    b[row][col] = value;
    this.board.set(b);
    this.solution.set(null);
    this.resetAC3();

    if (value === 0) {
      this.setCellConflict(row, col, false);
      this.clearStatus();
      return;
    }

    // Validate against the board without this cell's value so the cell
    // doesn't conflict with itself.
    const boardWithout = b.map(r => [...r]);
    boardWithout[row][col] = 0;

    this.svc.validateCell(boardWithout, row, col, value).subscribe({
      next: (r) => {
        this.setCellConflict(row, col, !r.valid);
        if (!r.valid) {
          this.setError(`${value} conflicts with a peer cell.`);
        } else {
          this.clearStatus();
        }
      }
    });
  }

  hasAnyConflict(): boolean {
    return this.cellConflict().some(row => row.some(v => v));
  }

  // ── solve ─────────────────────────────────────────────────────────────────

  solve() {
    this.resetAC3();
    this.loading.set(true);
    this.setStatus('Solving…');
    this.svc.solve(this.board()).subscribe({
      next: (r) => {
        this.loading.set(false);
        if (r.status === 'solved' && r.solution) {
          this.solution.set(r.solution);
          this.setStatus('Solved.');
        } else if (r.status === 'invalid') {
          this.setError('Board has conflicts — cannot solve.');
        } else {
          this.setError('No solution exists for this puzzle.');
        }
      },
      error: () => { this.loading.set(false); this.setError('Solve request failed.'); }
    });
  }

  clearSolution() {
    this.solution.set(null);
    this.clearStatus();
  }

  // ── ac3 ───────────────────────────────────────────────────────────────────

  runAC3() {
    // Always run AC-3 on the original puzzle, not the solution overlay.
    // Clear the solution first so the domain display is unambiguous.
    this.solution.set(null);
    this.stopPlayer();
    this.resetAC3();
    this.ac3Status.set('loading');
    this.setStatus('Running AC-3…');

    this.svc.arcConsistencySteps(this.board()).subscribe({
      next: (r) => {
        if (r.status === 'invalid') {
          this.ac3Status.set('idle');
          this.setError('Board is invalid — cannot run AC-3.');
          return;
        }
        if (r.status === 'already_solved') {
          this.ac3Status.set('idle');
          this.setError('The board is already fully solved. AC-3 has nothing to propagate.');
          return;
        }
        this.ac3Steps.set(r.steps);
        this.initialDomains.set(r.initial_domains);
        this.ac3FinalBoard.set(r.final_board);
        this.currentStepIdx.set(-1);
        this.ac3Status.set('playing');
        this.ac3Msg.set(`${r.steps.length} pruning revisions. Step through or press Play.`);
        this.clearStatus();
      },
      error: () => { this.ac3Status.set('idle'); this.setError('AC-3 request failed.'); }
    });
  }

  play() {
    if (this.playerInterval) return;
    this.playerInterval = setInterval(() => {
      const next = this.currentStepIdx() + 1;
      if (next >= this.ac3Steps().length) {
        this.stopPlayer();
        this.ac3Status.set('done');
        this.currentStepIdx.set(this.ac3Steps().length - 1);
      } else {
        this.currentStepIdx.set(next);
      }
    }, this.playSpeed());
  }

  pause() { this.stopPlayer(); }

  stepForward() {
    const next = this.currentStepIdx() + 1;
    if (next < this.ac3Steps().length) {
      this.currentStepIdx.set(next);
    } else {
      this.currentStepIdx.set(this.ac3Steps().length - 1);
      this.ac3Status.set('done');
    }
  }

  stepBack() {
    const prev = this.currentStepIdx() - 1;
    this.currentStepIdx.set(Math.max(-1, prev));
    if (this.ac3Status() === 'done') this.ac3Status.set('playing');
  }

  jumpToStart() {
    this.currentStepIdx.set(-1);
    if (this.ac3Status() === 'done') this.ac3Status.set('playing');
  }

  jumpToEnd() {
    this.currentStepIdx.set(this.ac3Steps().length - 1);
    this.ac3Status.set('done');
  }

  onSpeedChange(ms: number) {
    this.playSpeed.set(ms);
    if (this.isPlaying()) { this.pause(); this.play(); }
  }

  isPlaying(): boolean { return this.playerInterval !== null; }

  resetAC3() {
    this.stopPlayer();
    this.ac3Steps.set([]);
    this.initialDomains.set(null);
    this.ac3FinalBoard.set(null);
    this.currentStepIdx.set(-1);
    this.ac3Status.set('idle');
    this.ac3Msg.set('');
  }

  private stopPlayer() {
    if (this.playerInterval) {
      clearInterval(this.playerInterval);
      this.playerInterval = null;
    }
  }

  // ── board cell display helpers ────────────────────────────────────────────

  // The digit to show in a cell. During AC-3, the solution overlay is cleared,
  // so this always returns the original puzzle value.
  cellValue(row: number, col: number): number {
    const sol = this.solution();
    if (sol) return sol[row][col];
    return this.board()[row][col];
  }

  // True when backtracking filled this cell (wasn't in the original puzzle).
  isSolvedCell(row: number, col: number): boolean {
    const sol = this.solution();
    return !!sol && this.board()[row][col] === 0 && sol[row][col] !== 0;
  }

  isXi(row: number, col: number): boolean {
    const s = this.currentStep();
    return !!s && s.xi[0] === row && s.xi[1] === col;
  }

  isXj(row: number, col: number): boolean {
    const s = this.currentStep();
    return !!s && s.xj[0] === row && s.xj[1] === col;
  }

  domainAt(row: number, col: number): number[] {
    const d = this.currentDomains();
    return d ? d[row][col] : [];
  }

  isSingleton(row: number, col: number): boolean {
    return this.domainAt(row, col).length === 1;
  }

  // The domain to render in the cell overlay for the current step.
  // For Xi we include the values being removed right now so the user
  // sees them struck-through before they disappear.
  // For every other cell we just show the current domain.
  domainForOverlay(row: number, col: number): number[] {
    const step = this.currentStep();
    if (!step || step.xi[0] !== row || step.xi[1] !== col) {
      return this.domainAt(row, col);
    }
    // Reconstruct Xi's domain before this revision = current domain + removed values
    return [...this.domainAt(row, col), ...step.removed].sort((a, b) => a - b);
  }

  isRemovedInStep(row: number, col: number, v: number): boolean {
    const step = this.currentStep();
    return !!step && step.xi[0] === row && step.xi[1] === col && step.removed.includes(v);
  }

  // ── progress ──────────────────────────────────────────────────────────────

  progressPct(): number {
    const steps = this.ac3Steps().length;
    if (!steps) return 0;
    return Math.round(((this.currentStepIdx() + 1) / steps) * 100);
  }

  // ── box border helpers ────────────────────────────────────────────────────

  boxBorderRight(col: number): boolean { return col === 2 || col === 5; }
  boxBorderBottom(row: number): boolean { return row === 2 || row === 5; }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  ngOnDestroy() { this.stopPlayer(); }

  // ── private helpers ───────────────────────────────────────────────────────

  private resetAll() {
    this.stopPlayer();
    this.resetAC3();
    this.solution.set(null);
    this.clearStatus();
  }

  private applyPuzzle(raw: number[][]) {
    this.board.set(raw.map(r => [...r]));
    this.given.set(raw.map(r => r.map(v => v !== 0)));
    this.cellConflict.set(this.emptyMask());
    this.solution.set(null);
    this.resetAC3();
  }

  private setCellConflict(row: number, col: number, conflict: boolean) {
    const cc = this.cellConflict().map(r => [...r]);
    cc[row][col] = conflict;
    this.cellConflict.set(cc);
  }

  private setStatus(msg: string) {
    this.statusMsg.set(msg);
    this.statusIsError.set(false);
  }

  private setError(msg: string) {
    this.statusMsg.set(msg);
    this.statusIsError.set(true);
  }

  private clearStatus() {
    this.statusMsg.set('');
    this.statusIsError.set(false);
  }

  private emptyGrid(): number[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(0));
  }

  private emptyMask(): boolean[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(false));
  }
}
