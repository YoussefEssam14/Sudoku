export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme';
export type Mode = 'preset' | 'custom';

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
  steps: AC3Step[];
}

export interface SolveResponse {
  status: 'solved' | 'unsolvable' | 'invalid';
  solution: number[][] | null;
}

export interface GenerateResponse {
  difficulty: Difficulty;
  puzzle: number[][];
  solution: number[][];
}

export interface ValidateCellResponse {
  valid: boolean;
  conflicts: { first: [number, number]; second: [number, number] }[];
}

export interface ValidateResponse {
  valid: boolean;
  conflicts: { first: [number, number]; second: [number, number] }[];
}
