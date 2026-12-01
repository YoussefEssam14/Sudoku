import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AC3StepsResponse,
  BenchmarkResponse,
  Difficulty,
  GenerateResponse,
  SolveResponse,
  ValidateCellResponse,
  ValidateResponse,
  ValidateSolvableResponse,
} from './sudoku.types';

@Injectable({ providedIn: 'root' })
export class SudokuService {
  private readonly base = 'http://localhost:8000/sudoku';

  constructor(private http: HttpClient) {}

  getPreset(): Observable<{ board: number[][]; solution: number[][] | null }> {
    return this.http.get<{ board: number[][]; solution: number[][] | null }>(`${this.base}/preset`);
  }

  generate(difficulty: Difficulty, seed?: number): Observable<GenerateResponse> {
    return this.http.post<GenerateResponse>(`${this.base}/generate`, { difficulty, seed });
  }

  solve(board: number[][]): Observable<SolveResponse> {
    return this.http.post<SolveResponse>(`${this.base}/solve`, { board });
  }

  validate(board: number[][]): Observable<ValidateResponse> {
    return this.http.post<ValidateResponse>(`${this.base}/validate`, { board });
  }

  validateSolvable(board: number[][]): Observable<ValidateSolvableResponse> {
    return this.http.post<ValidateSolvableResponse>(`${this.base}/validate-solvable`, { board });
  }

  validateCell(board: number[][], row: number, col: number, value: number): Observable<ValidateCellResponse> {
    return this.http.post<ValidateCellResponse>(`${this.base}/validate-cell`, { board, row, col, value });
  }

  arcConsistencySteps(board: number[][]): Observable<AC3StepsResponse> {
    return this.http.post<AC3StepsResponse>(`${this.base}/arc-consistency/steps`, { board });
  }

  benchmark(seed?: number): Observable<BenchmarkResponse> {
    const query = seed !== undefined ? `?seed=${seed}` : '';
    return this.http.get<BenchmarkResponse>(`${this.base}/benchmark${query}`);
  }
}
