export type Difficulty = 'easy' | 'medium' | 'expert' | 'hard' | 'extreme';
export type Mode = 'play' | 'custom' | 'benchmark';

export interface AC3Step {
  xi: [number, number];
  xj: [number, number];
  removed: number[];
  xi_domain_after: number[];
  domains_snapshot: number[][][] | null;
  contradiction: boolean;
}

export interface AC3StepsResponse {
  status: 'consistent' | 'inconsistent' | 'invalid' | 'already_solved';
  initial_domains: number[][][] | null;
  final_domains: number[][][] | null;
  final_board: number[][] | null;
  elapsed_ms?: number;
  total_revisions?: number;
  solved_by_ac3_only?: boolean;
  steps: AC3Step[];
}

export interface SolveTraceStep {
  type: 'ac3_assign' | 'guess' | 'backtrack';
  cell: [number, number];
  value: number;
  depth: number;
}

export interface SolveResponse {
  status: 'solved' | 'unsolvable' | 'invalid';
  solution: number[][] | null;
  elapsed_ms: number;
  backtracks: number;
  guesses: number;
  ac3_revisions: number;
  solved_by_ac3_only: boolean;
  trace: SolveTraceStep[];
}

export interface GenerateResponse {
  difficulty: Difficulty;
  puzzle: number[][];
  solution: number[][];
}

export interface ConflictPair {
  first: [number, number];
  second: [number, number];
}

export interface ValidateCellResponse {
  valid: boolean;
  conflicts: ConflictPair[];
}

export interface ValidateResponse {
  valid: boolean;
  conflicts: ConflictPair[];
}

export interface ValidateSolvableResponse {
  valid: boolean;
  solvable: boolean;
  conflicts: ConflictPair[];
  elapsed_ms: number;
  backtracks: number;
}

export interface BenchmarkRow {
  difficulty: Difficulty;
  empty_cells: number;
  solved: boolean;
  elapsed_ms: number;
  backtracks: number;
  guesses: number;
  ac3_revisions: number;
  solved_by_ac3_only: boolean;
}

export interface BenchmarkResponse {
  results: BenchmarkRow[];
}
