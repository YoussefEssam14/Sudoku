import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BenchmarkRow } from './sudoku.types';

@Component({
  selector: 'app-benchmark-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="benchmark-card">
      <div class="benchmark-header">
        <div>
          <h2>Difficulty &amp; Performance Comparison</h2>
          <p>Generates random solvable puzzles via Backtracking and measures AC-3 + MRV Backtracking solve time.</p>
        </div>
        <button type="button" class="btn-primary" (click)="run.emit()" [disabled]="loading">
          {{ loading ? 'Running...' : 'Run Benchmark' }}
        </button>
      </div>

      @if (rows.length > 0) {
        <table class="benchmark-table">
          <thead>
            <tr>
              <th>Difficulty</th>
              <th>Empty Cells</th>
              <th>Solve Time</th>
              <th>Guesses</th>
              <th>Backtracks</th>
              <th>AC-3 Revisions</th>
              <th>Solved by AC-3 Only</th>
            </tr>
          </thead>
          <tbody>
            @for (row of rows; track row.difficulty) {
              <tr>
                <td><strong>{{ row.difficulty | titlecase }}</strong></td>
                <td>{{ row.empty_cells }}</td>
                <td>{{ row.elapsed_ms }} ms</td>
                <td>{{ row.guesses }}</td>
                <td>{{ row.backtracks }}</td>
                <td>{{ row.ac3_revisions }}</td>
                <td>
                  <span class="badge" [class.badge-yes]="row.solved_by_ac3_only">
                    {{ row.solved_by_ac3_only ? 'Yes' : 'No (Needed BT)' }}
                  </span>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
  styles: [`
    .benchmark-card {
      background: #ffffff;
      border: 1px solid #e5e9f0;
      border-radius: 10px;
      padding: 22px;
    }
    .benchmark-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 18px;
    }
    .benchmark-header h2 {
      margin: 0 0 4px;
      font-size: 20px;
      color: #344861;
    }
    .benchmark-header p {
      margin: 0;
      font-size: 14px;
      color: #6e7c8c;
    }
    .btn-primary {
      border: none;
      background: #0072e3;
      color: #ffffff;
      font-family: inherit;
      font-size: 15px;
      font-weight: 700;
      padding: 11px 18px;
      border-radius: 8px;
      cursor: pointer;
    }
    .btn-primary:hover:not(:disabled) {
      background: #005bb5;
    }
    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .benchmark-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    .benchmark-table th, .benchmark-table td {
      padding: 12px 14px;
      text-align: left;
      border-bottom: 1px solid #e5e9f0;
    }
    .benchmark-table th {
      font-weight: 700;
      color: #6e7c8c;
      background: #f8fafc;
    }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: #f1f5f9;
      color: #475569;
    }
    .badge.badge-yes {
      background: #d1fae5;
      color: #047857;
    }
  `],
})
export class BenchmarkPanelComponent {
  @Input() rows: BenchmarkRow[] = [];
  @Input() loading = false;
  @Output() run = new EventEmitter<void>();
}
