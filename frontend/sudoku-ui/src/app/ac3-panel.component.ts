import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AC3Step } from './sudoku.types';

@Component({
  selector: 'app-ac3-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="ac3-drawer">
      <div class="ac3-drawer-header">
        <div>
          <h3>Arc Consistency (AC-3) Visualizer</h3>
          <p class="ac3-summary">{{ message }}</p>
        </div>
        <div class="ac3-header-actions">
          @if (canApply) {
            <button type="button" class="btn-outline" (click)="applyToBoard.emit()">
              Apply Singletons to Board
            </button>
          }
          <button type="button" class="btn-outline" (click)="closePanel.emit()">Close AC-3</button>
        </div>
      </div>

      @if (steps.length > 0) {
        <div class="ac3-controls-bar">
          <div class="ac3-transport">
            <button type="button" class="btn-sm" (click)="stepBack.emit()" [disabled]="currentStepIdx < 0">
              Prev
            </button>
            <button type="button" class="btn-sm primary" (click)="togglePlay.emit()">
              {{ isPlaying ? 'Pause' : 'Play' }}
            </button>
            <button
              type="button"
              class="btn-sm"
              (click)="stepForward.emit()"
              [disabled]="currentStepIdx >= steps.length - 1"
            >
              Next
            </button>
          </div>

          <div class="ac3-progress-wrap">
            <div class="ac3-progress-track">
              <div class="ac3-progress-fill" [style.width.%]="progressPct"></div>
            </div>
            <span class="ac3-counter">Step {{ currentStepIdx + 1 }} / {{ steps.length }}</span>
          </div>

          <label class="speed-select">
            Speed
            <select [ngModel]="playSpeed" (ngModelChange)="speedChange.emit(+$event)">
              <option [ngValue]="800">Slow</option>
              <option [ngValue]="350">Normal</option>
              <option [ngValue]="120">Fast</option>
              <option [ngValue]="30">Turbo</option>
            </select>
          </label>
        </div>

        @if (currentStep; as st) {
          <div class="current-arc-box">
            <span class="arc-pill xi">Xi: R{{ st.xi[0] + 1 }}C{{ st.xi[1] + 1 }}</span>
            <span class="arc-arrow">&rarr;</span>
            <span class="arc-pill xj">Xj: R{{ st.xj[0] + 1 }}C{{ st.xj[1] + 1 }}</span>
            <span>
              Removed <strong>{{ '{' + st.removed.join(', ') + '}' }}</strong> from D(Xi).
              Remaining: <strong>{{ '{' + st.xi_domain_after.join(', ') + '}' }}</strong>
              @if (st.xi_domain_after.length === 1) {
                <span class="singleton-tag">Singleton!</span>
              }
            </span>
          </div>
        }

        <div class="ac3-log">
          @for (s of steps; track $index) {
            <button
              type="button"
              class="ac3-log-item"
              [class.active]="$index === currentStepIdx"
              [class.is-singleton]="s.xi_domain_after.length === 1"
              (click)="jumpToStep.emit($index)"
            >
              <span class="log-idx">#{{ $index + 1 }}</span>
              <span class="log-arc">
                (R{{ s.xi[0] + 1 }}C{{ s.xi[1] + 1 }}, R{{ s.xj[0] + 1 }}C{{ s.xj[1] + 1 }})
              </span>
              <span class="log-removed">-{{ s.removed.join(',') }}</span>
              <span class="log-after">&rarr; {{ '{' + s.xi_domain_after.join(',') + '}' }}</span>
            </button>
          }
        </div>
      }
    </section>
  `,
  styles: [`
    .ac3-drawer {
      margin-top: 28px;
      background: #f8fafc;
      border: 1px solid #e5e9f0;
      border-radius: 10px;
      padding: 18px;
    }
    .ac3-drawer-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }
    .ac3-drawer-header h3 {
      margin: 0 0 2px;
      font-size: 17px;
      color: #344861;
    }
    .ac3-summary {
      margin: 0;
      font-size: 13px;
      color: #6e7c8c;
    }
    .ac3-header-actions, .ac3-transport {
      display: flex;
      gap: 8px;
    }
    .btn-outline, .btn-sm {
      border: 1px solid #cfd8e3;
      background: #ffffff;
      color: #344861;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      padding: 7px 12px;
      border-radius: 6px;
      cursor: pointer;
    }
    .btn-sm.primary {
      background: #0072e3;
      border-color: #0072e3;
      color: #ffffff;
    }
    .btn-outline:hover:not(:disabled), .btn-sm:hover:not(:disabled) {
      background: #f3f6fa;
    }
    .btn-sm.primary:hover:not(:disabled) {
      background: #005bb5;
    }
    .btn-sm:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .ac3-controls-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
      margin-bottom: 12px;
    }
    .ac3-progress-wrap {
      flex: 1;
      min-width: 180px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .ac3-progress-track {
      flex: 1;
      height: 8px;
      background: #e5e9f0;
      border-radius: 999px;
      overflow: hidden;
    }
    .ac3-progress-fill {
      height: 100%;
      background: #0072e3;
      transition: width 0.15s;
    }
    .ac3-counter {
      font-size: 13px;
      font-weight: 600;
      color: #344861;
      white-space: nowrap;
    }
    .speed-select {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: #6e7c8c;
    }
    .speed-select select {
      padding: 5px 8px;
      border: 1px solid #cfd8e3;
      border-radius: 6px;
      font-family: inherit;
      font-size: 13px;
      color: #344861;
      background: #ffffff;
    }
    .current-arc-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      background: #ffffff;
      border: 1px solid #e5e9f0;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 12px;
      font-size: 13px;
    }
    .arc-pill {
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 5px;
    }
    .arc-pill.xi {
      background: #fef08a;
      color: #854d0e;
    }
    .arc-pill.xj {
      background: #bbf7d0;
      color: #166534;
    }
    .singleton-tag {
      margin-left: 6px;
      font-size: 11px;
      font-weight: 700;
      background: #ccfbf1;
      color: #0f766e;
      padding: 2px 6px;
      border-radius: 4px;
    }
    .ac3-log {
      max-height: 190px;
      overflow-y: auto;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
      gap: 6px;
    }
    .ac3-log-item {
      border: 1px solid #e5e9f0;
      background: #ffffff;
      border-radius: 6px;
      padding: 6px 8px;
      font-family: inherit;
      font-size: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      text-align: left;
      color: #344861;
    }
    .ac3-log-item:hover, .ac3-log-item.active {
      border-color: #0072e3;
    }
    .ac3-log-item.active {
      background: #e8f2fc;
    }
    .ac3-log-item.is-singleton {
      border-left: 3px solid #0d9488;
    }
    .log-idx {
      color: #94a3b8;
      font-weight: 700;
    }
    .log-arc {
      font-weight: 600;
    }
    .log-removed {
      color: #dc2626;
      font-weight: 700;
    }
    .log-after {
      color: #0d9488;
      margin-left: auto;
    }
  `],
})
export class Ac3PanelComponent {
  @Input() message = '';
  @Input() steps: AC3Step[] = [];
  @Input() currentStepIdx = -1;
  @Input() currentStep: AC3Step | null = null;
  @Input() isPlaying = false;
  @Input() playSpeed = 350;
  @Input() canApply = false;

  @Output() togglePlay = new EventEmitter<void>();
  @Output() stepBack = new EventEmitter<void>();
  @Output() stepForward = new EventEmitter<void>();
  @Output() jumpToStep = new EventEmitter<number>();
  @Output() speedChange = new EventEmitter<number>();
  @Output() applyToBoard = new EventEmitter<void>();
  @Output() closePanel = new EventEmitter<void>();

  get progressPct(): number {
    if (this.steps.length === 0) return 0;
    return Math.round(((this.currentStepIdx + 1) / this.steps.length) * 100);
  }
}
