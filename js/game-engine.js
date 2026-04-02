// ════════════════════════════════════════════════════════════
//  game-engine.js  —  Pure game logic (no side-effects)
//  All functions are stateless and importable by app.js
// ════════════════════════════════════════════════════════════

export const WINNING_LINES = [
  [0, 1, 2], // top row
  [3, 4, 5], // middle row
  [6, 7, 8], // bottom row
  [0, 3, 6], // left col
  [1, 4, 7], // middle col
  [2, 5, 8], // right col
  [0, 4, 8], // diagonal \
  [2, 4, 6], // diagonal /
];

/**
 * Returns a fresh, empty 9-cell board.
 * @returns {string[]}
 */
export function createBoard() {
  return Array(9).fill('');
}

/**
 * Checks whether the board has a winner.
 * @param {string[]} board
 * @returns {{ winner: string, line: number[] } | null}
 */
export function checkWinner(board) {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  return null;
}

/**
 * Returns true when the board is full and there is no winner.
 * @param {string[]} board
 * @returns {boolean}
 */
export function isDraw(board) {
  return board.every((c) => c !== '') && !checkWinner(board);
}

// ─── Minimax with alpha-beta pruning ─────────────────────────────────────────
//  Convention: bot = 'O' (maximiser), human = 'X' (minimiser).
//  Score scale: +10 = bot wins, -10 = human wins, 0 = draw.
//  Depth is subtracted/added so shallower wins are preferred.

/**
 * @param {string[]} board  – mutable copy used during recursion
 * @param {number}   depth
 * @param {boolean}  isMax  – true when it is the bot's (O's) turn
 * @param {number}   alpha
 * @param {number}   beta
 * @returns {number}
 */
function minimax(board, depth, isMax, alpha, beta) {
  const result = checkWinner(board);
  if (result) return result.winner === 'O' ? 10 - depth : depth - 10;
  if (board.every((c) => c !== '')) return 0;

  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = 'O';
      best = Math.max(best, minimax(board, depth + 1, false, alpha, beta));
      board[i] = '';
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break; // beta cut-off
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = 'X';
      best = Math.min(best, minimax(board, depth + 1, true, alpha, beta));
      board[i] = '';
      beta = Math.min(beta, best);
      if (beta <= alpha) break; // alpha cut-off
    }
    return best;
  }
}

/**
 * Returns the index (0-8) of the best cell for the bot to play.
 *
 * @param {string[]} board      – current board state (unchanged)
 * @param {'easy'|'medium'|'hard'} difficulty
 * @returns {number|null}       – cell index, or null when no move possible
 */
export function getBotMove(board, difficulty) {
  const available = board
    .map((v, i) => (v === '' ? i : null))
    .filter((i) => i !== null);

  if (!available.length) return null;

  // Easy: fully random
  if (difficulty === 'easy') {
    return available[Math.floor(Math.random() * available.length)];
  }

  // Medium: 50 % random, 50 % optimal
  if (difficulty === 'medium' && Math.random() < 0.5) {
    return available[Math.floor(Math.random() * available.length)];
  }

  // Hard (and medium's smart branch): minimax
  let bestScore = -Infinity;
  let bestMove = available[0];
  const copy = [...board];

  for (const i of available) {
    copy[i] = 'O';
    const score = minimax([...copy], 0, false, -Infinity, Infinity);
    copy[i] = '';
    if (score > bestScore) {
      bestScore = score;
      bestMove = i;
    }
  }

  return bestMove;
}
