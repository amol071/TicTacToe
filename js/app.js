// ════════════════════════════════════════════════════════════
//  app.js  —  Application state, Firebase sync, UI management
// ════════════════════════════════════════════════════════════

import { firebaseConfig } from './config.js';
import { createBoard, checkWinner, isDraw, getBotMove, WINNING_LINES } from './game-engine.js';

// ─── Firebase imports (via importmap) ────────────────────────────────────────
import { initializeApp } from 'firebase/app';
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  remove,
  onValue,
  onDisconnect,
} from 'firebase/database';

// ─── Firebase bootstrap ───────────────────────────────────────────────────────
const CONFIG_PLACEHOLDER = 'YOUR_API_KEY';
const isConfigured = firebaseConfig.apiKey !== CONFIG_PLACEHOLDER;

let db = null;

if (isConfigured) {
  try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
  } catch (err) {
    console.error('Firebase init error:', err);
  }
}

// ─── App state ────────────────────────────────────────────────────────────────
const state = {
  mode: null,           // 'pvp' | 'pve'
  board: createBoard(),
  currentPlayer: 'X',
  myRole: null,         // 'X' | 'O'
  sessionId: null,
  sessionRef: null,
  unsubscribe: null,    // Firebase onValue unsubscribe fn
  scores: { X: 0, O: 0, draws: 0 },
  difficulty: 'hard',
  gameOver: false,
  botThinking: false,
};

// ─── Utility: generate session ID (avoids ambiguous chars) ───────────────────
const SAFE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function generateSessionId() {
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += SAFE_CHARS[Math.floor(Math.random() * SAFE_CHARS.length)];
  }
  return id;
}

// ─── Screen management ────────────────────────────────────────────────────────
const screens = {
  menu:         document.getElementById('screen-menu'),
  difficulty:   document.getElementById('screen-difficulty'),
  lobby:        document.getElementById('screen-lobby'),
  sessionTaken: document.getElementById('screen-session-taken'),
  game:         document.getElementById('screen-game'),
};

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove('active'));
  if (screens[name]) screens[name].classList.add('active');
}

// ─── Toast notifications ──────────────────────────────────────────────────────
let toastTimer = null;

function showToast(message, duration = 2800) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

// ─── Board rendering ──────────────────────────────────────────────────────────
function renderBoard(board, winLine = null, disabled = false) {
  const el = document.getElementById('board');
  el.innerHTML = '';

  board.forEach((cell, i) => {
    const btn = document.createElement('button');
    let cls = 'cell';
    if (cell === 'X') cls += ' cell-x';
    if (cell === 'O') cls += ' cell-o';
    if (winLine && winLine.includes(i)) cls += ' cell-win';
    btn.className = cls;
    btn.textContent = cell;
    btn.setAttribute('aria-label', cell ? `Cell ${i + 1}: ${cell}` : `Cell ${i + 1}: empty`);
    btn.disabled = disabled || !!cell;
    btn.onclick = () => handleCellClick(i);
    el.appendChild(btn);
  });
}

// ─── UI helpers ───────────────────────────────────────────────────────────────
function setStatusText(text, cls = '') {
  const el = document.getElementById('status-text');
  el.textContent = text;
  el.className = cls;
}

function updateScoreUI() {
  document.getElementById('score-x').textContent = state.scores.X;
  document.getElementById('score-o').textContent = state.scores.O;
  document.getElementById('score-draws').textContent = state.scores.draws ?? 0;
}

function setActiveTurnCard(player) {
  document.getElementById('player-card-x').classList.toggle('active-turn', player === 'X');
  document.getElementById('player-card-o').classList.toggle('active-turn', player === 'O');
}

function setPlayerNames(xName, oName) {
  document.getElementById('player-name-x').textContent = xName;
  document.getElementById('player-name-o').textContent = oName;
}

function showYouBadge(role) {
  document.getElementById('you-badge-x').style.display = role === 'X' ? 'block' : 'none';
  document.getElementById('you-badge-o').style.display = role === 'O' ? 'block' : 'none';
}

function setNewRoundEnabled(enabled) {
  document.getElementById('btn-new-round').disabled = !enabled;
}

// ─── Compute winning line from a board snapshot ───────────────────────────────
function computeWinLine(board) {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return [a, b, c];
    }
  }
  return null;
}

// ════════════════════════════════════════════════════════════
//  PVP — Firebase session management
// ════════════════════════════════════════════════════════════

async function createSession() {
  if (!isConfigured || !db) {
    showToast('⚠ Firebase is not configured. Edit js/config.js first.');
    return;
  }

  const id = generateSessionId();
  state.sessionId = id;
  state.myRole = 'X';
  state.mode = 'pvp';
  state.scores = { X: 0, O: 0, draws: 0 };
  state.board = createBoard();
  state.currentPlayer = 'X';
  state.gameOver = false;

  const sessionRef = ref(db, `sessions/${id}`);
  state.sessionRef = sessionRef;

  const sessionData = {
    board: createBoard(),
    currentPlayer: 'X',
    status: 'waiting',
    winner: null,
    scores: { X: 0, O: 0, draws: 0 },
    xConnected: true,
    oConnected: false,
    createdAt: Date.now(),
  };

  try {
    await set(sessionRef, sessionData);
  } catch (err) {
    console.error('Failed to create session:', err);
    showToast('Failed to create session. Check your Firebase config.');
    return;
  }

  // If X leaves, delete the entire session
  onDisconnect(sessionRef).remove();

  // Update URL
  history.pushState(null, '', `?session=${id}`);

  // Show lobby
  const fullUrl = `${location.origin}${location.pathname}?session=${id}`;
  document.getElementById('lobby-link').value = fullUrl;
  showScreen('lobby');

  // Listen for opponent to join
  const unsub = onValue(sessionRef, (snapshot) => {
    if (!snapshot.exists()) return;
    const data = snapshot.val();
    if (data.status === 'playing') {
      unsub();
      state.unsubscribe = null;
      startPvPGame('X');
      subscribeToSession();
    }
  });
  state.unsubscribe = unsub;
}

async function joinSession(id) {
  if (!isConfigured || !db) {
    showToast('⚠ Firebase is not configured. Edit js/config.js first.');
    showScreen('menu');
    return;
  }

  const sessionRef = ref(db, `sessions/${id}`);
  state.sessionRef = sessionRef;

  let snapshot;
  try {
    snapshot = await get(sessionRef);
  } catch (err) {
    console.error('Failed to read session:', err);
    showToast('Could not connect to session. Check Firebase config.');
    showScreen('menu');
    return;
  }

  if (!snapshot.exists()) {
    showToast('Session not found. Ask your friend to share a new link.');
    history.pushState(null, '', location.pathname);
    showScreen('menu');
    return;
  }

  const data = snapshot.val();

  if (data.status !== 'waiting') {
    showScreen('sessionTaken');
    return;
  }

  state.sessionId = id;
  state.myRole = 'O';
  state.mode = 'pvp';
  state.board = data.board || createBoard();
  state.currentPlayer = data.currentPlayer || 'X';
  state.scores = data.scores || { X: 0, O: 0, draws: 0 };
  state.gameOver = false;

  try {
    await update(sessionRef, { status: 'playing', oConnected: true });
  } catch (err) {
    console.error('Failed to join session:', err);
    showToast('Failed to join session.');
    showScreen('menu');
    return;
  }

  // If O disconnects, mark them gone (session remains for X)
  onDisconnect(ref(db, `sessions/${id}/oConnected`)).set(false);

  startPvPGame('O');
  subscribeToSession();
}

function startPvPGame(myRole) {
  state.myRole = myRole;
  state.mode = 'pvp';
  state.gameOver = false;

  const xName = myRole === 'X' ? 'You (X)' : 'Friend (X)';
  const oName = myRole === 'O' ? 'You (O)' : 'Friend (O)';
  setPlayerNames(xName, oName);
  showYouBadge(myRole);
  updateScoreUI();
  setNewRoundEnabled(false);

  renderBoard(state.board, null, state.currentPlayer !== state.myRole);
  setStatusText(
    state.currentPlayer === state.myRole
      ? 'Your turn'
      : "Opponent's turn"
  );
  setActiveTurnCard(state.currentPlayer);

  showScreen('game');
}

function subscribeToSession() {
  if (!state.sessionRef) return;

  const unsub = onValue(state.sessionRef, (snapshot) => {
    if (!snapshot.exists()) {
      // Session deleted (X left or cleanup)
      cleanupState();
      showToast('Session ended. Returning to menu…');
      showScreen('menu');
      return;
    }

    const data = snapshot.val();

    // O disconnected and we are X
    if (data.oConnected === false && state.myRole === 'X' && !state.gameOver) {
      handleOpponentDisconnected();
      return;
    }

    // Sync board & current player
    // Normalise board: Firebase may return an object with numeric keys instead
    // of a plain array when some cells are empty strings.
    const rawBoard = data.board;
    state.board = Array.isArray(rawBoard)
      ? rawBoard
      : (rawBoard ? Array.from({ length: 9 }, (_, i) => rawBoard[i] || '') : createBoard());
    state.currentPlayer = data.currentPlayer || 'X';
    state.scores = data.scores || { X: 0, O: 0, draws: 0 };

    updateScoreUI();

    if (data.status === 'finished') {
      const winResult = checkWinner(state.board);
      const winLine = winResult ? winResult.line : null;
      renderBoard(state.board, winLine, true);
      // Scores are already synced from Firebase above; pass skipScoreUpdate=true
      applyEndGameUI(data.winner, winLine, true);
    } else {
      const myTurn = state.currentPlayer === state.myRole;
      renderBoard(state.board, null, !myTurn || state.gameOver);
      setActiveTurnCard(state.currentPlayer);

      if (myTurn) {
        setStatusText('Your turn');
      } else {
        setStatusText("Opponent's turn");
      }
      setNewRoundEnabled(false);
    }
  });

  state.unsubscribe = unsub;
}

function handleOpponentDisconnected() {
  state.gameOver = true;
  renderBoard(state.board, null, true);
  setStatusText('Opponent disconnected');
  setNewRoundEnabled(false);
  showToast('Your opponent disconnected. Returning to menu…', 3500);

  setTimeout(() => {
    cleanupAndExit();
  }, 3500);
}

async function handlePvPMove(index) {
  if (state.gameOver) return;
  if (state.currentPlayer !== state.myRole) return;
  if (state.board[index]) return;

  const newBoard = [...state.board];
  newBoard[index] = state.myRole;

  const winResult = checkWinner(newBoard);
  const draw = !winResult && isDraw(newBoard);

  const nextPlayer = state.myRole === 'X' ? 'O' : 'X';
  const isFinished = !!(winResult || draw);
  const winner = winResult ? winResult.winner : (draw ? 'draw' : null);

  const updates = {
    board: newBoard,
    currentPlayer: isFinished ? state.currentPlayer : nextPlayer,
    status: isFinished ? 'finished' : 'playing',
    winner: winner,
  };

  if (isFinished) {
    const newScores = { ...state.scores };
    if (winner === 'draw') {
      newScores.draws = (newScores.draws || 0) + 1;
    } else if (winner) {
      newScores[winner] = (newScores[winner] || 0) + 1;
    }
    updates.scores = newScores;
  }

  try {
    await update(state.sessionRef, updates);
  } catch (err) {
    console.error('Move update failed:', err);
    showToast('Move failed — connection issue?');
  }
}

async function handleNewRoundPvP() {
  if (!state.sessionRef) return;
  // Only X can call new round (to avoid race conditions)
  if (state.myRole !== 'X') {
    showToast('Waiting for Player X to start the new round…');
    return;
  }

  const freshBoard = createBoard();
  state.gameOver = false;

  try {
    await update(state.sessionRef, {
      board: freshBoard,
      currentPlayer: 'X',
      status: 'playing',
      winner: null,
      scores: state.scores,
    });
  } catch (err) {
    console.error('New round update failed:', err);
    showToast('Failed to start new round.');
  }
}

async function cleanupAndExit() {
  // Unsubscribe listener first
  if (state.unsubscribe) {
    state.unsubscribe();
    state.unsubscribe = null;
  }

  // Remove session from Firebase (deletes all data including scores)
  if (state.sessionRef) {
    try {
      await remove(state.sessionRef);
    } catch (_) { /* already deleted or no network — fine */ }
    state.sessionRef = null;
  }

  // Clean URL
  history.pushState(null, '', location.pathname);

  cleanupState();
  showScreen('menu');
}

function cleanupState() {
  state.mode = null;
  state.board = createBoard();
  state.currentPlayer = 'X';
  state.myRole = null;
  state.sessionId = null;
  state.sessionRef = null;
  state.scores = { X: 0, O: 0, draws: 0 };
  state.gameOver = false;
  state.botThinking = false;

  if (state.unsubscribe) {
    state.unsubscribe();
    state.unsubscribe = null;
  }
}

// ════════════════════════════════════════════════════════════
//  PVE — Local AI game
// ════════════════════════════════════════════════════════════

function startPvE(difficulty) {
  state.mode = 'pve';
  state.difficulty = difficulty;
  state.myRole = 'X';
  state.board = createBoard();
  state.currentPlayer = 'X';
  state.scores = { X: 0, O: 0, draws: 0 };
  state.gameOver = false;
  state.botThinking = false;

  const diffLabel = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  setPlayerNames('You (X)', `Bot — ${diffLabel} (O)`);
  showYouBadge('X');
  updateScoreUI();
  setNewRoundEnabled(false);

  renderBoard(state.board, null, false);
  setStatusText('Your turn');
  setActiveTurnCard('X');

  showScreen('game');
}

function handlePvEMove(index) {
  if (state.gameOver) return;
  if (state.currentPlayer !== 'X') return;
  if (state.board[index]) return;
  if (state.botThinking) return;

  state.board[index] = 'X';
  state.currentPlayer = 'O';

  const winResult = checkWinner(state.board);
  if (winResult) {
    renderBoard(state.board, winResult.line, true);
    applyEndGameUI('X', winResult.line);
    return;
  }
  if (isDraw(state.board)) {
    renderBoard(state.board, null, true);
    applyEndGameUI('draw', null);
    return;
  }

  renderBoard(state.board, null, true); // disable during bot think
  setStatusText('Bot is thinking…');
  setActiveTurnCard('O');
  state.botThinking = true;

  setTimeout(() => {
    if (state.gameOver) { state.botThinking = false; return; }

    const botIndex = getBotMove(state.board, state.difficulty);
    if (botIndex !== null) {
      state.board[botIndex] = 'O';
      state.currentPlayer = 'X';
    }
    state.botThinking = false;

    const botWin = checkWinner(state.board);
    if (botWin) {
      renderBoard(state.board, botWin.line, true);
      applyEndGameUI('O', botWin.line);
      return;
    }
    if (isDraw(state.board)) {
      renderBoard(state.board, null, true);
      applyEndGameUI('draw', null);
      return;
    }

    renderBoard(state.board, null, false);
    setStatusText('Your turn');
    setActiveTurnCard('X');
  }, 420);
}

function handleNewRoundPvE() {
  state.board = createBoard();
  state.currentPlayer = 'X';
  state.gameOver = false;
  state.botThinking = false;

  renderBoard(state.board, null, false);
  setStatusText('Your turn');
  setActiveTurnCard('X');
  setNewRoundEnabled(false);
}

// ════════════════════════════════════════════════════════════
//  Shared end-game UI
// ════════════════════════════════════════════════════════════

/**
 * @param {string|null} winner       - 'X', 'O', 'draw', or null
 * @param {number[]|null} winLine    - winning cell indices
 * @param {boolean} skipScoreUpdate  - true in PvP (scores already synced from Firebase)
 */
function applyEndGameUI(winner, winLine, skipScoreUpdate = false) {
  state.gameOver = true;

  if (winner === 'draw') {
    if (!skipScoreUpdate) state.scores.draws = (state.scores.draws || 0) + 1;
    setStatusText('Draw!', 'status-draw');
    setActiveTurnCard(null);
  } else if (winner === 'X') {
    if (!skipScoreUpdate) state.scores.X = (state.scores.X || 0) + 1;
    const label = (state.mode === 'pve' || state.myRole === 'X') ? 'You win! 🎉' : 'X wins!';
    setStatusText(label, 'status-win-x');
    setActiveTurnCard(null);
  } else if (winner === 'O') {
    if (!skipScoreUpdate) state.scores.O = (state.scores.O || 0) + 1;
    const label = (state.mode === 'pve') ? 'Bot wins!' : (state.myRole === 'O' ? 'You win! 🎉' : 'O wins!');
    setStatusText(label, 'status-win-o');
    setActiveTurnCard(null);
  }

  updateScoreUI();
  renderBoard(state.board, winLine, true);

  // Enable new round
  // PvP: only X can trigger it (shown to both, O gets a toast)
  setNewRoundEnabled(true);
}

// ════════════════════════════════════════════════════════════
//  Unified cell click handler
// ════════════════════════════════════════════════════════════

function handleCellClick(index) {
  if (state.gameOver) return;
  if (state.mode === 'pvp') {
    handlePvPMove(index);
  } else if (state.mode === 'pve') {
    handlePvEMove(index);
  }
}

// ════════════════════════════════════════════════════════════
//  Copy link helper
// ════════════════════════════════════════════════════════════

function copyLobbyLink() {
  const input = document.getElementById('lobby-link');
  const btn = document.getElementById('btn-copy-link');
  const text = input.value;

  const markCopied = () => {
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.textContent = 'Copy';
      btn.classList.remove('copied');
    }, 2000);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(markCopied).catch(() => {
      // Fallback
      input.select();
      document.execCommand('copy');
      markCopied();
    });
  } else {
    input.select();
    try { document.execCommand('copy'); } catch (_) {}
    markCopied();
  }
}

// ════════════════════════════════════════════════════════════
//  Initialisation
// ════════════════════════════════════════════════════════════

function init() {
  // ── Wire buttons ──────────────────────────────────────────

  // Menu
  document.getElementById('btn-pvp').addEventListener('click', () => {
    if (!isConfigured) {
      showToast('⚠ Fill in js/config.js with your Firebase config first!', 4000);
      return;
    }
    createSession();
  });

  document.getElementById('btn-pve').addEventListener('click', () => {
    showScreen('difficulty');
  });

  // Difficulty screen
  document.getElementById('btn-back-from-difficulty').addEventListener('click', () => {
    showScreen('menu');
  });

  document.querySelectorAll('.btn-difficulty').forEach((btn) => {
    btn.addEventListener('click', () => {
      const diff = btn.dataset.difficulty;
      startPvE(diff);
    });
  });

  // Lobby
  document.getElementById('btn-copy-link').addEventListener('click', copyLobbyLink);

  document.getElementById('btn-cancel-lobby').addEventListener('click', () => {
    cleanupAndExit();
  });

  // Session taken
  document.getElementById('btn-session-taken-home').addEventListener('click', () => {
    history.pushState(null, '', location.pathname);
    showScreen('menu');
  });

  // Game
  document.getElementById('btn-new-round').addEventListener('click', () => {
    if (state.mode === 'pvp') {
      handleNewRoundPvP();
    } else {
      handleNewRoundPvE();
    }
  });

  document.getElementById('btn-quit').addEventListener('click', () => {
    if (state.mode === 'pvp') {
      cleanupAndExit();
    } else {
      cleanupState();
      showScreen('menu');
    }
  });

  // ── Check for session in URL ───────────────────────────────
  const params = new URLSearchParams(window.location.search);
  const sessionParam = params.get('session');

  if (sessionParam) {
    if (!isConfigured) {
      showToast('⚠ Firebase is not configured — cannot join session. Edit js/config.js first.', 5000);
      history.pushState(null, '', location.pathname);
      showScreen('menu');
    } else {
      joinSession(sessionParam);
    }
  } else {
    showScreen('menu');
  }

  // ── Render an empty board so game screen looks right ───────
  renderBoard(createBoard(), null, true);

  // ── Handle page unload for PvP ─────────────────────────────
  window.addEventListener('beforeunload', () => {
    if (state.mode === 'pvp' && state.sessionRef) {
      // onDisconnect will fire automatically; also attempt sync remove
      remove(state.sessionRef).catch(() => {});
    }
  });

  // ── Handle browser back/forward ────────────────────────────
  window.addEventListener('popstate', () => {
    const p = new URLSearchParams(window.location.search);
    if (!p.get('session') && state.mode === 'pvp') {
      cleanupAndExit();
    }
  });
}

document.addEventListener('DOMContentLoaded', init);
