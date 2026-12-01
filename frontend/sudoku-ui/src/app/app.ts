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

  // ── mode ──────────────────────────────────────────
  mode = signal<Mode>('preset');

  // ── board state ───────────────────────────────────
  // board[r][c] = 0 means empty
  board = signal<number[][]>(this.emptyBoard());
  // which cells were given (locked in the puzzle, not user-editable in preset mode)
  given = signal<boolean[][]>(this.emptyMask());
  // per-cell conflict flag (for interactive mode)
  cellConflict = signal<boolean[][]>(this.emptyMask());
  // solution overlay
  solution = signal<number[][] | null>(null);

  // ── generate controls ─────────────────────────────
  difficulty = signal<Difficulty>('medium');
  readonly difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'extreme'];

  // ── ac3 player ────────────────────────────────────
  ac3Steps = signal<AC3Step[]>([]);
  initialDomains = signal<number[][][] | null>(null);
  currentStepIdx = signal<number>(-1);  // -1 = not started / showing initial
  ac3Status = signal<'idle' | 'loading' | 'playing' | 'done'>('idle');
  ac3FinalBoard = signal<number[][] | null>(null);
  playerInterval: ReturnType<typeof setInterval> | null = null;
  playSpeed = signal<number>(600); // ms per step

  // current displayed domains: snapshot from step or initial
  currentDomains = computed<number[][][] | null>(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    if (idx < 0) return this.initialDomains();
    // walk back to find the last step that has a snapshot
    for (let i = idx; i >= 0; i--) {
      if (steps[i].domains_snapshot) return steps[i].domains_snapshot;
    }
    return this.initialDomains();
  });

  currentStep = computed<AC3Step | null>(() => {
    const idx = this.currentStepIdx();
    const steps = this.ac3Steps();
    return idx >= 0 && idx < steps.length ? steps[idx] : null;
  });

  // ── ui state ──────────────────────────────────────
  statusMsg = signal<string>('');
  loading = signal<boolean>(false);

  constructor(private svc: SudokuService) {
    this.loadPreset();
  }

  // ── mode switch ───────────────────────────────────

  setMode(m: Mode) {
    this.stopPlayer();
    this.mode.set(m);
    this.resetAC3();
    this.solution.set(null);
    this.statusMsg.set('');
    if (m === 'preset') {
      this.loadPreset();
    } else {
      this.board.set(this.emptyBoard());
      this.given.set(this.emptyMask());
      this.cellConflict.set(this.emptyMask());
    }
  }

  // ── preset ────────────────────────────────────────

  loadPreset() {
    this.loading.set(true);
    this.svc.getPreset().subscribe({
      next: (r) => {
        this.applyBoard(r.board, true);
        this.loading.set(false);
        this.statusMsg.set('Preset puzzle loaded.');
      },
      error: () => { this.loading.set(false); this.statusMsg.set('Could not reach backend.'); }
    });
  }

  generate() {
    this.stopPlayer();
    this.resetAC3();
    this.solution.set(null);
    this.loading.set(true);
    this.svc.generate(this.difficulty()).subscribe({
      next: (r) => {
        this.applyBoard(r.puzzle, true);
        this.loading.set(false);
        this.statusMsg.set(`Generated ${r.difficulty} puzzle.`);
      },
      error: () => { this.loading.set(false); this.statusMsg.set('Generation failed.'); }
    });
  }

  // ── interactive (custom mode) ─────────────────────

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
      this.clearConflict(row, col);
      return;
    }

    // validate the cell against the current board state without this cell
    const boardWithout = b.map(r => [...r]);
    boardWithout[row][col] = 0;

    this.svc.validateCell(boardWithout, row, col, value).subscribe({
      next: (r) => {
        const cc = this.cellConflict().map(row => [...row]);
        cc[row][col] = !r.valid;
        this.cellConflict.set(cc);
        this.statusMsg.set(r.valid ? '' : `Conflict: ${value} already appears in a peer cell.`);
      }
    });
  }

  clearCell(row: number, col: number) {
    const b = this.board().map(r => [...r]);
    b[row][col] = 0;
    this.board.set(b);
    this.clearConflict(row, col);
  }

  private clearConflict(row: number, col: number) {
    const cc = this.cellConflict().map(r => [...r]);
    cc[row][col] = false;
    this.cellConflict.set(cc);
    this.statusMsg.set('');
  }

  hasAnyConflict(): boolean {
    return this.cellConflict().some(row => row.some(v => v));
  }

  // ── solve ─────────────────────────────────────────

  solve() {
    this.loading.set(true);
    this.statusMsg.set('Solving…');
    this.svc.solve(this.board()).subscribe({
      next: (r) => {
        this.loading.set(false);
        if (r.status === 'solved' && r.solution) {
          this.solution.set(r.solution);
          this.statusMsg.set('Solved!');
        } else {
          this.statusMsg.set(r.status === 'invalid' ? 'Board has conflicts.' : 'No solution exists.');
        }
      },
      error: () => { this.loading.set(false); this.statusMsg.set('Solve request failed.'); }
    });
  }

  // ── ac3 ───────────────────────────────────────────

  runAC3() {
    this.stopPlayer();
    this.resetAC3();
    this.ac3Status.set('loading');
    this.statusMsg.set('Running AC-3…');

    this.svc.arcConsistencySteps(this.board()).subscribe({
      next: (r) => {
        if (r.status === 'invalid') {
          this.ac3Status.set('idle');
          this.statusMsg.set('Board is invalid, cannot run AC-3.');
          return;
        }
        this.ac3Steps.set(r.steps);
        this.initialDomains.set(r.initial_domains);
        this.ac3FinalBoard.set(r.final_board);
        this.currentStepIdx.set(-1);
        this.ac3Status.set('playing');
        this.statusMsg.set(`AC-3: ${r.steps.length} revisions that pruned domains. Use the controls to step through.`);
      },
      error: () => { this.ac3Status.set('idle'); this.statusMsg.set('AC-3 request failed.'); }
    });
  }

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

  onSpeedChange(ms: number) {
    this.playSpeed.set(ms);
    if (this.isPlaying()) { this.pause(); this.play(); }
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

  pause() {
    this.stopPlayer();
  }

  resetAC3() {
    this.stopPlayer();
    this.ac3Steps.set([]);
    this.initialDomains.set(null);
    this.ac3FinalBoard.set(null);
    this.currentStepIdx.set(-1);
    this.ac3Status.set('idle');
  }

  private stopPlayer() {
    if (this.playerInterval) {
      clearInterval(this.playerInterval);
      this.playerInterval = null;
    }
  }

  jumpToStart() { this.currentStepIdx.set(-1); if (this.ac3Status() === 'done') this.ac3Status.set('playing'); }
  jumpToEnd() { this.currentStepIdx.set(this.ac3Steps().length - 1); this.ac3Status.set('done'); }

  isPlaying(): boolean { return this.playerInterval !== null; }

  // ── cell display helpers ──────────────────────────

  cellValue(row: number, col: number): number {
    const sol = this.solution();
    if (sol) return sol[row][col];
    return this.board()[row][col];
  }

  isSolved(row: number, col: number): boolean {
    const sol = this.solution();
    if (!sol) return false;
    return this.board()[row][col] === 0 && sol[row][col] !== 0;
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

  // Returns the full domain at (row,col) BEFORE the current step's revision,
  // so the overlay can show removed values as struck-through.
  domainBeforeStep(row: number, col: number): number[] {
    const step = this.currentStep();
    if (!step) return this.domainAt(row, col);
    // Only Xi's domain changes in this step
    if (step.xi[0] !== row || step.xi[1] !== col) return this.domainAt(row, col);
    // Reconstruct: current domain + removed values
    return [...this.domainAt(row, col), ...step.removed].sort((a, b) => a - b);
  }

  isRemovedInStep(row: number, col: number, v: number): boolean {
    const step = this.currentStep();
    if (!step) return false;
    if (step.xi[0] !== row || step.xi[1] !== col) return false;
    return step.removed.includes(v);
  }

  boxBorderRight(col: number): boolean { return col === 2 || col === 5; }
  boxBorderBottom(row: number): boolean { return row === 2 || row === 5; }

  range9 = Array.from({ length: 9 }, (_, i) => i);

  progressPct(): number {
    const steps = this.ac3Steps().length;
    if (!steps) return 0;
    return Math.round(((this.currentStepIdx() + 1) / steps) * 100);
  }

  // ── lifecycle ─────────────────────────────────────

  ngOnDestroy() { this.stopPlayer(); }

  // ── helpers ───────────────────────────────────────

  private applyBoard(raw: number[][], lockGivens: boolean) {
    this.board.set(raw.map(r => [...r]));
    if (lockGivens) {
      this.given.set(raw.map(r => r.map(v => v !== 0)));
    } else {
      this.given.set(this.emptyMask());
    }
    this.cellConflict.set(this.emptyMask());
  }

  private emptyBoard(): number[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(0));
  }

  private emptyMask(): boolean[][] {
    return Array.from({ length: 9 }, () => Array(9).fill(false));
  }
}
