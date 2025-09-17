const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const scoreEl = document.querySelector("#score");
const bestEl = document.querySelector("#best");
const speedEl = document.querySelector("#speed");
const pauseBtn = document.querySelector("#pauseBtn");
const overlay = document.querySelector("#overlay");
const overlayTitle = document.querySelector("#overlayTitle");
const overlaySubtitle = document.querySelector("#overlaySubtitle");
const resumeBtn = document.querySelector("#resumeBtn");
const restartBtn = document.querySelector("#restartBtn");
const controlButtons = document.querySelectorAll(".control-btn");

const config = {
  tileSize: 24,
  grid: 20,
  baseSpeed: 140,
  boostSpeed: 0.7,
  boostDuration: 6000,
  boostSpawnRate: 4,
  particleCount: 14,
  boostLifetime: 8000,
};

const state = {
  snake: [],
  direction: { x: 1, y: 0 },
  pendingDirection: { x: 1, y: 0 },
  food: null,
  boost: null,
  score: 0,
  best: readBestScore(),
  speedMultiplier: 1,
  boostTimer: 0,
  stepsSinceBoostSpawn: 0,
  particles: [],
  isPaused: false,
  isGameOver: false,
};

let lastTime = 0;
let accumulator = 0;
let audioCtx;
let swipeStart = null;

function init() {
  setupCanvas();
  const startX = Math.floor(config.grid / 2);
  state.snake = [
    { x: startX - 2, y: startX },
    { x: startX - 1, y: startX },
    { x: startX, y: startX },
  ];
  state.direction = { x: 1, y: 0 };
  state.pendingDirection = { x: 1, y: 0 };
  state.score = 0;
  state.speedMultiplier = 1;
  state.boostTimer = 0;
  state.stepsSinceBoostSpawn = 0;
  state.particles = [];
  state.isPaused = false;
  state.isGameOver = false;
  overlay.hidden = true;
  resumeBtn.hidden = false;
  spawnFood();
  state.boost = null;
  updateHud();
  updatePauseButton();
  canvas.focus();
  accumulator = 0;
  lastTime = performance.now();
}

function spawnFood() {
  state.food = randomFreeCell();
}

function spawnBoost() {
  state.boost = { ...randomFreeCell(), pulse: 0, ttl: config.boostLifetime };
}

function randomFreeCell() {
  let cell;
  const occupied = new Set(state.snake.map((segment) => segment.x + "," + segment.y));
  if (state.food) occupied.add(state.food.x + "," + state.food.y);
  if (state.boost) occupied.add(state.boost.x + "," + state.boost.y);

  do {
    cell = {
      x: Math.floor(Math.random() * config.grid),
      y: Math.floor(Math.random() * config.grid),
    };
  } while (occupied.has(cell.x + "," + cell.y));

  return cell;
}

function update(timestamp) {
  if (state.isPaused) {
    lastTime = timestamp;
    requestAnimationFrame(update);
    return;
  }

  const delta = timestamp - lastTime;
  lastTime = timestamp;
  accumulator += delta;

  const speed = config.baseSpeed * (state.speedMultiplier || 1);

  while (accumulator >= speed) {
    step();
    accumulator -= speed;
  }

  draw();
  requestAnimationFrame(update);
}

function step() {
  if (state.isGameOver) return;
  state.direction = state.pendingDirection;
  const next = {
    x: state.snake[state.snake.length - 1].x + state.direction.x,
    y: state.snake[state.snake.length - 1].y + state.direction.y,
  };

  if (next.x < 0 || next.x >= config.grid || next.y < 0 || next.y >= config.grid) {
    return gameOver("Вы ударились о стену");
  }

  if (state.snake.some((segment) => segment.x === next.x && segment.y === next.y)) {
    return gameOver("Самопересечение — бывает");
  }

  state.snake.push(next);

  if (state.food && next.x === state.food.x && next.y === state.food.y) {
    state.score += 10;
    pulseParticles(next, "food");
    playTone(220, 0.08, "triangle");
    spawnFood();
    state.stepsSinceBoostSpawn++;

    if (state.stepsSinceBoostSpawn >= config.boostSpawnRate && !state.boost) {
      spawnBoost();
      state.stepsSinceBoostSpawn = 0;
    }
  } else {
    state.snake.shift();
  }

  if (state.boost && next.x === state.boost.x && next.y === state.boost.y) {
    state.boost = null;
    state.speedMultiplier = Math.max(0.6, state.speedMultiplier * config.boostSpeed);
    state.boostTimer = config.boostDuration;
    pulseParticles(next, "boost");
    playTone(440, 0.18, "sawtooth");
  }

  const stepDuration = config.baseSpeed * (state.speedMultiplier || 1);

  if (state.boostTimer > 0) {
    state.boostTimer -= stepDuration;
    if (state.boostTimer <= 0) {
      state.speedMultiplier = 1;
      state.boostTimer = 0;
    }
  }

  if (state.boost) {
    state.boost.ttl -= stepDuration;
    if (state.boost.ttl <= 0) {
      state.boost = null;
    }
  }

  updateHud();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();
  drawSnake();
  drawFood();
  drawBoost();
  updateParticles();
}

function drawGrid() {
  ctx.strokeStyle = "rgba(77,255,181,0.08)";
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 23]);
  for (let i = 1; i < config.grid; i++) {
    const pos = i * config.tileSize;
    ctx.beginPath();
    ctx.moveTo(pos + 0.5, 0);
    ctx.lineTo(pos + 0.5, canvas.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos + 0.5);
    ctx.lineTo(canvas.width, pos + 0.5);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawSnake() {
  state.snake.forEach((segment, index) => {
    const intensity = index / state.snake.length;
    const x = segment.x * config.tileSize;
    const y = segment.y * config.tileSize;
    const gradient = ctx.createLinearGradient(x, y, x + config.tileSize, y + config.tileSize);
    gradient.addColorStop(0, "rgba(77,255,181," + (0.4 + intensity * 0.6) + ")");
    gradient.addColorStop(1, "rgba(0,255,213," + (0.6 + intensity * 0.4) + ")");

    ctx.fillStyle = gradient;
    ctx.shadowColor = "rgba(77,255,181,0.5)";
    ctx.shadowBlur = 18;
    ctx.fillRect(x + 2, y + 2, config.tileSize - 4, config.tileSize - 4);
    ctx.shadowBlur = 0;
  });

  const head = state.snake[state.snake.length - 1];
  const hx = head.x * config.tileSize + config.tileSize / 2;
  const hy = head.y * config.tileSize + config.tileSize / 2;
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.arc(hx + state.direction.x * 6, hy + state.direction.y * 6, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx + state.direction.y * 4, hy - state.direction.x * 4, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx - state.direction.y * 4, hy + state.direction.x * 4, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawFood() {
  if (!state.food) return;
  const { x, y } = state.food;
  const cx = x * config.tileSize + config.tileSize / 2;
  const cy = y * config.tileSize + config.tileSize / 2;
  const pulse = (Date.now() % 1000) / 1000;
  const radius = 6 + Math.sin(pulse * Math.PI * 2) * 3;
  const gradient = ctx.createRadialGradient(cx, cy, 2, cx, cy, 18);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.4, "rgba(77,255,181,0.9)");
  gradient.addColorStop(1, "rgba(77,255,181,0.0)");

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#4dffb5";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoost() {
  if (!state.boost) return;
  state.boost.pulse += 0.02;
  const { x, y, pulse } = state.boost;
  const cx = x * config.tileSize + config.tileSize / 2;
  const cy = y * config.tileSize + config.tileSize / 2;
  const radius = 8 + Math.sin(pulse * Math.PI * 2) * 4;
  const gradient = ctx.createRadialGradient(cx, cy, 4, cx, cy, 22);
  gradient.addColorStop(0, "rgba(0,255,213,0.95)");
  gradient.addColorStop(0.6, "rgba(0,255,213,0.55)");
  gradient.addColorStop(1, "rgba(0,255,213,0)");

  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

function pulseParticles(origin, type) {
  for (let i = 0; i < config.particleCount; i++) {
    const angle = (Math.PI * 2 * i) / config.particleCount + Math.random() * 0.4;
    const speed = 2 + Math.random() * 2;
    state.particles.push({
      x: origin.x * config.tileSize + config.tileSize / 2,
      y: origin.y * config.tileSize + config.tileSize / 2,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 20 + Math.random() * 10,
      type,
    });
  }
}

function updateParticles() {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const particle = state.particles[i];
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.life -= 1;

    const opacity = particle.life / 30;
    ctx.fillStyle =
      particle.type === "boost"
        ? `rgba(0,255,213,${opacity})`
        : `rgba(77,255,181,${opacity})`;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, 3, 0, Math.PI * 2);
    ctx.fill();

    if (particle.life <= 0) {
      state.particles.splice(i, 1);
    }
  }
}

function updateHud() {
  scoreEl.textContent = state.score;
  if (state.score > state.best) {
    state.best = state.score;
    writeBestScore(state.best);
  }
  bestEl.textContent = state.best;
  const displaySpeed = 1 / (state.speedMultiplier || 1);
  speedEl.textContent = `${displaySpeed.toFixed(1)}x`;
}

function setDirection(key) {
  const mapping = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
  };

  const dir = mapping[key];
  if (!dir) return;

  if (state.direction.x + dir.x === 0 && state.direction.y + dir.y === 0) {
    return;
  }

  state.pendingDirection = dir;
}

function handleKey(e) {
  if (e.key === " " || e.code === "Space") {
    togglePause();
    e.preventDefault();
    return;
  }

  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    setDirection(e.key);
    e.preventDefault();
  }

  const wasd = { w: "ArrowUp", s: "ArrowDown", a: "ArrowLeft", d: "ArrowRight" };
  if (wasd[e.key?.toLowerCase()]) {
    setDirection(wasd[e.key.toLowerCase()]);
    e.preventDefault();
  }
}

document.addEventListener("keydown", handleKey);
controlButtons.forEach((btn) =>
  btn.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    setDirection(btn.dataset.dir);
  })
);

canvas.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  swipeStart = { x: event.clientX, y: event.clientY };
});

canvas.addEventListener("pointerup", (event) => {
  event.preventDefault();
  if (!swipeStart) return;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  const distance = Math.hypot(dx, dy);
  if (distance > 24) {
    if (Math.abs(dx) > Math.abs(dy)) {
      setDirection(dx > 0 ? "ArrowRight" : "ArrowLeft");
    } else {
      setDirection(dy > 0 ? "ArrowDown" : "ArrowUp");
    }
  }
  swipeStart = null;
});

canvas.addEventListener("pointercancel", () => {
  swipeStart = null;
});

function togglePause() {
  if (state.isGameOver) return;
  state.isPaused = !state.isPaused;
  updatePauseButton();
  if (state.isPaused) {
    showOverlay("Пауза", "Сделайте вдох, а затем возвращайтесь к рекорду.");
  } else {
    overlay.hidden = true;
  }
}

pauseBtn.addEventListener("click", togglePause);
resumeBtn.addEventListener("click", () => {
  state.isPaused = false;
  updatePauseButton();
  overlay.hidden = true;
});
restartBtn.addEventListener("click", () => {
  init();
});

overlay.addEventListener("click", (event) => {
  if (event.target === overlay && !state.isGameOver) {
    state.isPaused = false;
    overlay.hidden = true;
  }
});

function gameOver(message) {
  state.isGameOver = true;
  state.isPaused = true;
  updatePauseButton();
  showOverlay("Конец игры", `${message}. Ваш счёт: ${state.score}`);
  playTone(130, 0.4, "square");
}

function showOverlay(title, subtitle) {
  overlayTitle.textContent = title;
  overlaySubtitle.textContent = subtitle;
  if (title === "Конец игры") {
    resumeBtn.hidden = true;
  } else {
    resumeBtn.hidden = false;
  }
  overlay.hidden = false;
}

function updatePauseButton() {
  pauseBtn.textContent = state.isPaused ? "Продолжить" : "Пауза";
  pauseBtn.disabled = state.isGameOver;
}

function readBestScore() {
  try {
    return Number(localStorage.getItem("neoSnakeBest") || 0);
  } catch (error) {
    console.warn("Не удалось получить рекорд", error);
    return 0;
  }
}

function writeBestScore(value) {
  try {
    localStorage.setItem("neoSnakeBest", value);
  } catch (error) {
    console.warn("Не удалось сохранить рекорд", error);
  }
}

function playTone(freq, duration, type = "sine") {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = freq;

    const now = audioCtx.currentTime;
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(0.2, now + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    oscillator.connect(gainNode).connect(audioCtx.destination);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  } catch (error) {
    console.warn("Audio playback failed", error);
  }
}

function start() {
  init();
  lastTime = performance.now();
  requestAnimationFrame(update);
}

function setupCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const size = config.tileSize * config.grid;
  const displaySize = Math.min(size, canvas.clientWidth || size);
  const scale = displaySize / size;
  const targetWidth = size * dpr;
  if (canvas.width !== targetWidth) {
    canvas.width = targetWidth;
    canvas.height = targetWidth;
  }
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
}

window.addEventListener("resize", setupCanvas);

start();
