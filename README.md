# Sudoku CSP Solver

A Sudoku web application built with FastAPI and Angular that models Sudoku as a Constraint Satisfaction Problem (CSP) and solves it using Arc Consistency (AC-3) and Backtracking with Minimum Remaining Values (MRV).

## Features

- **Play & AI Solve**: Interactive 9x9 Sudoku board with difficulty levels (`easy`, `medium`, `expert`, `hard`, `extreme`), puzzle generation via backtracking, notes, undo, erase, hints, timer, and live conflict checking.
- **Custom Board**: Enter or paste an 81-digit board, check rule conflicts and backtracking solvability, and solve it with the AI agent.
- **AC-3 Visualizer**: Step-by-step playback of arc revisions (`Xi -> Xj`), domain reductions, and singleton assignments.
- **Benchmarks**: Side-by-side solve time and backtrack comparison across all difficulty levels.

## Project Structure

- `backend/` - FastAPI server, CSP model, AC-3 + MRV backtracking solver, and puzzle generator.
- `frontend/sudoku-ui/` - Angular frontend.

## Run Locally

### Backend

```bash
cd backend
.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
```

### Frontend

```bash
cd frontend/sudoku-ui
npm install
npm start
```

Open `http://localhost:4200` in your browser.
