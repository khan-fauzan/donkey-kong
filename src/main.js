const canvas = document.querySelector("#game");
const overlay = document.querySelector("#overlay");
const startButton = document.querySelector("#startButton");
const hud = {
  score: document.querySelector("#score"),
  bonus: document.querySelector("#bonus"),
  lives: document.querySelector("#lives"),
  level: document.querySelector("#level"),
  sprayer: document.querySelector("#sprayer")
};

const WORLD = { w: 960, h: 720 };
const LEVELS = [
  {
    name: "Aster House",
    bgTop: [0.05, 0.13, 0.1, 1],
    bgBottom: [0.1, 0.22, 0.16, 1],
    bugSpeed: 1,
    spawnEvery: 1.35,
    clearKills: 22,
    kongDrift: 11
  },
  {
    name: "Ivy House",
    bgTop: [0.06, 0.12, 0.16, 1],
    bgBottom: [0.14, 0.2, 0.12, 1],
    bugSpeed: 1.2,
    spawnEvery: 1.1,
    clearKills: 28,
    kongDrift: 14
  },
  {
    name: "Orchid House",
    bgTop: [0.12, 0.09, 0.13, 1],
    bgBottom: [0.1, 0.18, 0.19, 1],
    bugSpeed: 1.38,
    spawnEvery: 0.92,
    clearKills: 34,
    kongDrift: 17
  }
];

const BUG_TYPES = [
  { kind: "buzzbee", score: 100, hp: 1, color: [0.96, 0.79, 0.22, 1], steal: false },
  { kind: "queen", score: 350, hp: 3, color: [0.95, 0.42, 0.78, 1], steal: false },
  { kind: "inchworm", score: 180, hp: 2, color: [0.43, 0.86, 0.34, 1], steal: true },
  { kind: "attacker", score: 220, hp: 1, color: [0.95, 0.21, 0.17, 1], steal: false },
  { kind: "beetle", score: 260, hp: 3, color: [0.28, 0.52, 0.95, 1], steal: true },
  { kind: "butterfly", score: 160, hp: 1, color: [0.93, 0.62, 0.98, 1], steal: true }
];

const keys = new Set();
let game = makeGame();
let lastTime = performance.now();

const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
if (!gl) {
  overlay.querySelector("p").textContent = "WebGL is not available in this browser.";
  startButton.disabled = true;
  throw new Error("WebGL unavailable");
}

const renderer = createRenderer(gl);

startButton.addEventListener("click", () => {
  game = makeGame();
  game.state = "playing";
  overlay.classList.add("hidden");
});

addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if ((game.state === "gameOver" || game.state === "title") && event.code === "Space") {
    startButton.click();
  }
});

addEventListener("keyup", (event) => keys.delete(event.code));
addEventListener("resize", fitCanvas);
fitCanvas();
requestAnimationFrame(tick);

function makeGame() {
  return {
    state: "title",
    score: 0,
    bonus: 5000,
    lives: 3,
    levelIndex: 0,
    round: 1,
    stageKills: 0,
    spawnTimer: 0.6,
    clearTimer: 0,
    message: "",
    player: {
      x: 480,
      y: 588,
      w: 34,
      h: 42,
      speed: 265,
      cooldown: 0,
      invulnerable: 0,
      superTimer: 5.5
    },
    kong: {
      x: 480,
      y: 176,
      w: 128,
      h: 106,
      sway: 0,
      stun: 0
    },
    sprays: [],
    bugs: [],
    particles: [],
    flowers: makeFlowers(),
    pickup: { x: 120, y: 548, w: 34, h: 28, active: true, pulse: 0 }
  };
}

function makeFlowers() {
  return Array.from({ length: 8 }, (_, i) => ({
    x: 118 + i * 96,
    y: 668,
    w: 34,
    h: 42,
    alive: true,
    bob: Math.random() * Math.PI * 2
  }));
}

function tick(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(tick);
}

function update(dt) {
  if (game.state !== "playing") {
    updateHud();
    return;
  }

  const level = LEVELS[game.levelIndex];
  const player = game.player;
  player.cooldown = Math.max(0, player.cooldown - dt);
  player.invulnerable = Math.max(0, player.invulnerable - dt);
  player.superTimer = Math.max(0, player.superTimer - dt);
  game.bonus = Math.max(0, game.bonus - dt * 7);

  const moveX = axis("ArrowRight", "KeyD") - axis("ArrowLeft", "KeyA");
  const moveY = axis("ArrowDown", "KeyS") - axis("ArrowUp", "KeyW");
  player.x = clamp(player.x + moveX * player.speed * dt, 64, WORLD.w - 64);
  player.y = clamp(player.y + moveY * player.speed * dt, 392, 606);

  if (keys.has("Space") && player.cooldown <= 0) {
    fireSpray();
    player.cooldown = player.superTimer > 0 ? 0.07 : 0.15;
  }

  if (game.pickup.active) {
    game.pickup.pulse += dt * 6;
    if (rectsOverlap(player, game.pickup)) {
      player.superTimer = 7.5;
      game.pickup.active = false;
      game.score += 500;
      burst(game.pickup.x, game.pickup.y, [0.55, 0.95, 1, 1], 18);
    }
  }

  game.kong.sway += dt * 2.2;
  game.kong.stun = Math.max(0, game.kong.stun - dt);
  game.kong.y = clamp(game.kong.y + level.kongDrift * dt * (game.kong.stun > 0 ? 0.1 : 1), 72, 232);

  updateSprays(dt);
  updateBugs(dt, level);
  updateParticles(dt);
  maybeSpawnBug(dt, level);

  if (game.kong.y <= 78 || game.stageKills >= level.clearKills) {
    clearStage();
  }

  updateHud();
}

function axis(a, b) {
  return keys.has(a) || keys.has(b) ? 1 : 0;
}

function fireSpray() {
  const wide = game.player.superTimer > 0;
  game.sprays.push({
    x: game.player.x,
    y: game.player.y - 28,
    w: wide ? 28 : 16,
    h: wide ? 78 : 56,
    vy: wide ? -780 : -650,
    life: wide ? 0.65 : 0.48,
    power: wide ? 2.1 : 1,
    color: wide ? [0.55, 0.95, 1, 0.86] : [0.74, 0.95, 0.83, 0.76]
  });
}

function updateSprays(dt) {
  for (const spray of game.sprays) {
    spray.y += spray.vy * dt;
    spray.life -= dt;

    if (rectsOverlap(spray, game.kong)) {
      game.kong.y -= 34 * spray.power * dt;
      game.kong.stun = 0.22;
      spray.life -= dt * 2;
      if (Math.random() < 0.35) {
        burst(spray.x, spray.y, [0.78, 1, 0.9, 1], 2);
      }
    }

    for (const bug of game.bugs) {
      if (bug.dead || !rectsOverlap(spray, bug)) continue;
      bug.hp -= spray.power;
      spray.life -= 0.08;
      bug.hit = 0.12;
      if (bug.hp <= 0) {
        killBug(bug);
      }
    }
  }

  game.sprays = game.sprays.filter((spray) => spray.life > 0 && spray.y + spray.h > -20);
}

function maybeSpawnBug(dt, level) {
  game.spawnTimer -= dt;
  if (game.spawnTimer > 0) return;

  const pressure = 1 - game.stageKills / level.clearKills;
  game.spawnTimer = level.spawnEvery * (0.82 + Math.random() * 0.5) * clamp(pressure + 0.42, 0.55, 1.3);
  const type = BUG_TYPES[Math.floor(Math.random() * BUG_TYPES.length)];
  const side = Math.random() < 0.5 ? -1 : 1;
  const flower = game.flowers.filter((item) => item.alive)[Math.floor(Math.random() * game.flowers.filter((item) => item.alive).length)];
  game.bugs.push({
    ...type,
    x: side < 0 ? 36 : WORLD.w - 36,
    y: 110 + Math.random() * 190,
    w: type.kind === "queen" ? 46 : 34,
    h: type.kind === "queen" ? 36 : 28,
    vx: side * (70 + Math.random() * 55) * level.bugSpeed * -1,
    vy: (22 + Math.random() * 34) * level.bugSpeed,
    hp: type.hp + Math.floor(game.levelIndex / 2),
    baseHp: type.hp,
    phase: Math.random() * Math.PI * 2,
    targetFlower: type.steal && flower ? flower : null,
    carrying: null,
    hit: 0,
    dead: false
  });
}

function updateBugs(dt, level) {
  for (const bug of game.bugs) {
    bug.phase += dt * 4;
    bug.hit = Math.max(0, bug.hit - dt);

    if (bug.carrying) {
      bug.y -= (95 + 18 * level.bugSpeed) * dt;
      bug.x += Math.sin(bug.phase) * 88 * dt;
      if (bug.y < -40) {
        bug.dead = true;
        game.bonus = Math.max(0, game.bonus - 700);
      }
      continue;
    }

    if (bug.targetFlower?.alive && bug.y > 525) {
      bug.x += Math.sign(bug.targetFlower.x - bug.x) * 120 * level.bugSpeed * dt;
    } else {
      bug.x += bug.vx * dt + Math.sin(bug.phase) * 46 * dt;
      bug.y += bug.vy * dt;
    }

    if (bug.kind === "attacker" && bug.y > 335) {
      bug.x += Math.sign(game.player.x - bug.x) * 120 * dt;
      bug.y += 48 * dt;
    }

    if (bug.x < 24 || bug.x > WORLD.w - 24) bug.vx *= -1;

    if (bug.targetFlower?.alive && rectsOverlap(bug, bug.targetFlower)) {
      bug.carrying = bug.targetFlower;
      bug.targetFlower.alive = false;
      bug.w += 10;
      bug.h += 8;
      game.bonus = Math.max(0, game.bonus - 250);
    }

    if (rectsOverlap(bug, game.player) && game.player.invulnerable <= 0) {
      loseLife();
      break;
    }

    if (bug.y > WORLD.h + 60) {
      bug.dead = true;
      game.bonus = Math.max(0, game.bonus - 150);
    }
  }

  game.bugs = game.bugs.filter((bug) => !bug.dead);
}

function killBug(bug) {
  bug.dead = true;
  game.score += bug.score;
  game.stageKills += 1;
  if (bug.carrying) {
    bug.carrying.alive = true;
    bug.carrying = null;
  }
  burst(bug.x, bug.y, bug.color, bug.kind === "queen" ? 18 : 10);
}

function loseLife() {
  game.lives -= 1;
  burst(game.player.x, game.player.y, [1, 0.32, 0.2, 1], 28);
  if (game.lives <= 0) {
    game.state = "gameOver";
    overlay.classList.remove("hidden");
    overlay.querySelector("h1").textContent = "Game Over";
    overlay.querySelector("p").textContent = `Final score: ${Math.floor(game.score)}.`;
    startButton.textContent = "Play Again";
    return;
  }

  game.player.x = 480;
  game.player.y = 588;
  game.player.invulnerable = 2.2;
  game.player.superTimer = 5.5;
  game.bugs = [];
  game.sprays = [];
  game.pickup = { x: 120, y: 548, w: 34, h: 28, active: true, pulse: 0 };
}

function clearStage() {
  const awarded = Math.floor(game.bonus);
  game.score += awarded;
  game.levelIndex = (game.levelIndex + 1) % LEVELS.length;
  game.round += 1;
  game.stageKills = 0;
  game.bonus = 5000 + game.levelIndex * 750 + Math.floor(game.round / 3) * 350;
  game.spawnTimer = 1.1;
  game.bugs = [];
  game.sprays = [];
  game.flowers = makeFlowers();
  game.kong.y = 176;
  game.player.x = 480;
  game.player.y = 588;
  game.player.superTimer = 5.5;
  game.pickup = { x: WORLD.w - 140, y: 548, w: 34, h: 28, active: true, pulse: 0 };
  burst(WORLD.w / 2, 115, [1, 0.86, 0.32, 1], 44);
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 160;
    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 3 + Math.random() * 5,
      life: 0.35 + Math.random() * 0.45,
      color
    });
  }
}

function updateParticles(dt) {
  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 120 * dt;
    particle.life -= dt;
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);
}

function updateHud() {
  hud.score.textContent = Math.floor(game.score).toString();
  hud.bonus.textContent = Math.floor(game.bonus).toString();
  hud.lives.textContent = game.lives.toString();
  hud.level.textContent = `${game.levelIndex + 1}.${((game.round - 1) % 3) + 1}`;
  hud.sprayer.textContent = game.player.superTimer > 0 ? `${game.player.superTimer.toFixed(1)}s` : "Normal";
}

function draw() {
  const level = LEVELS[game.levelIndex];
  renderer.begin(level.bgTop, level.bgBottom);
  drawGreenhouse(level);
  drawFlowers();
  drawPickup();
  drawKong();
  drawSprays();
  drawBugs();
  drawPlayer();
  drawParticles();
  renderer.flush();
}

function drawGreenhouse(level) {
  for (let x = 80; x < WORLD.w; x += 120) {
    renderer.line(x, 44, x - 38, WORLD.h, 5, [0.22, 0.44, 0.31, 0.35]);
    renderer.line(x, 44, x + 38, WORLD.h, 5, [0.22, 0.44, 0.31, 0.35]);
  }

  renderer.rect(0, 648, WORLD.w, 72, [0.11, 0.22, 0.13, 1]);
  renderer.rect(0, 680, WORLD.w, 40, [0.18, 0.12, 0.09, 1]);
  drawPlatform(100, 604, 760, 22);
  drawPlatform(166, 494, 628, 18);
  drawPlatform(235, 384, 490, 18);

  renderer.line(394, 44, 394 + Math.sin(game.kong.sway) * 10, 215, 7, [0.36, 0.74, 0.32, 1]);
  renderer.line(566, 44, 566 + Math.cos(game.kong.sway) * 10, 215, 7, [0.36, 0.74, 0.32, 1]);
  renderer.rect(0, 36, WORLD.w, 18, [0.34, 0.55, 0.36, 1]);

  const clearRatio = game.stageKills / LEVELS[game.levelIndex].clearKills;
  renderer.rect(24, 24, 160, 10, [0.12, 0.22, 0.18, 1]);
  renderer.rect(24, 24, 160 * clamp(clearRatio, 0, 1), 10, [0.98, 0.76, 0.24, 1]);
  renderer.rect(776, 24, 160, 10, [0.12, 0.22, 0.18, 1]);
  renderer.rect(776, 24, 160 * clamp((232 - game.kong.y) / 154, 0, 1), 10, [0.67, 0.93, 1, 1]);

  if (level.name) {
    renderer.rect(408, 18, 144, 22, [0.08, 0.15, 0.12, 0.74]);
  }
}

function drawPlatform(x, y, w, h) {
  renderer.rect(x, y, w, h, [0.42, 0.28, 0.18, 1]);
  renderer.rect(x, y, w, 5, [0.78, 0.48, 0.24, 1]);
  for (let rung = x + 18; rung < x + w; rung += 46) {
    renderer.rect(rung, y + 4, 8, h + 9, [0.25, 0.16, 0.12, 1]);
  }
}

function drawFlowers() {
  for (const flower of game.flowers) {
    if (!flower.alive) continue;
    flower.bob += 0.02;
    const x = flower.x;
    const y = flower.y + Math.sin(flower.bob) * 2;
    renderer.line(x, y + 16, x, y - 14, 4, [0.29, 0.72, 0.31, 1]);
    renderer.circle(x, y - 18, 10, [1, 0.84, 0.28, 1], 16);
    renderer.circle(x - 9, y - 15, 8, [0.94, 0.38, 0.58, 1], 14);
    renderer.circle(x + 9, y - 15, 8, [0.94, 0.38, 0.58, 1], 14);
    renderer.circle(x, y - 26, 8, [0.94, 0.38, 0.58, 1], 14);
  }
}

function drawPickup() {
  if (!game.pickup.active) return;
  const p = game.pickup;
  const glow = 0.72 + Math.sin(p.pulse) * 0.18;
  renderer.circle(p.x, p.y, 25, [0.3, 0.85, 1, 0.18], 24);
  renderer.rect(p.x - 16, p.y - 10, 32, 20, [0.66, 0.9, 1, glow]);
  renderer.rect(p.x + 10, p.y - 5, 18, 10, [0.96, 0.98, 1, 1]);
  renderer.rect(p.x - 22, p.y + 7, 17, 7, [0.14, 0.34, 0.52, 1]);
}

function drawKong() {
  const k = game.kong;
  const x = k.x + Math.sin(k.sway) * 8;
  const y = k.y;
  const fur = k.stun > 0 ? [0.66, 0.36, 0.2, 1] : [0.42, 0.22, 0.13, 1];
  renderer.circle(x, y + 54, 58, fur, 28);
  renderer.circle(x - 50, y + 60, 25, fur, 18);
  renderer.circle(x + 50, y + 60, 25, fur, 18);
  renderer.circle(x, y + 18, 44, fur, 26);
  renderer.circle(x - 16, y + 15, 7, [0.05, 0.04, 0.03, 1], 12);
  renderer.circle(x + 16, y + 15, 7, [0.05, 0.04, 0.03, 1], 12);
  renderer.rect(x - 22, y + 36, 44, 9, [0.94, 0.78, 0.52, 1]);
  renderer.rect(x - 16, y + 46, 32, 8, [0.16, 0.08, 0.06, 1]);
  renderer.line(x - 48, y + 24, x - 84, y - 6, 13, fur);
  renderer.line(x + 48, y + 24, x + 84, y - 6, 13, fur);
}

function drawPlayer() {
  const p = game.player;
  if (p.invulnerable > 0 && Math.floor(p.invulnerable * 12) % 2 === 0) return;
  renderer.rect(p.x - 13, p.y - 20, 26, 34, [0.9, 0.78, 0.46, 1]);
  renderer.circle(p.x, p.y - 33, 15, [0.98, 0.75, 0.52, 1], 18);
  renderer.rect(p.x - 17, p.y - 49, 34, 12, [0.9, 0.94, 0.82, 1]);
  renderer.rect(p.x - 23, p.y - 43, 46, 8, [0.38, 0.68, 0.42, 1]);
  renderer.rect(p.x + 10, p.y - 13, 28, 10, [0.68, 0.9, 0.96, 1]);
  renderer.rect(p.x - 12, p.y + 12, 9, 25, [0.22, 0.22, 0.18, 1]);
  renderer.rect(p.x + 4, p.y + 12, 9, 25, [0.22, 0.22, 0.18, 1]);
}

function drawSprays() {
  for (const spray of game.sprays) {
    const alpha = clamp(spray.life * 2, 0.08, 0.85);
    renderer.rect(spray.x - spray.w / 2, spray.y, spray.w, spray.h, [spray.color[0], spray.color[1], spray.color[2], alpha]);
    renderer.circle(spray.x, spray.y, spray.w * 0.62, [spray.color[0], spray.color[1], spray.color[2], alpha * 0.8], 14);
  }
}

function drawBugs() {
  for (const bug of game.bugs) {
    const color = bug.hit > 0 ? [1, 1, 1, 1] : bug.color;
    renderer.circle(bug.x, bug.y, bug.w * 0.48, color, 16);
    renderer.circle(bug.x - bug.w * 0.38, bug.y - 4, bug.w * 0.28, [0.82, 0.95, 1, 0.48], 12);
    renderer.circle(bug.x + bug.w * 0.38, bug.y - 4, bug.w * 0.28, [0.82, 0.95, 1, 0.48], 12);
    renderer.circle(bug.x - 7, bug.y - 5, 3, [0.03, 0.03, 0.02, 1], 8);
    renderer.circle(bug.x + 7, bug.y - 5, 3, [0.03, 0.03, 0.02, 1], 8);
    if (bug.carrying) {
      renderer.line(bug.x, bug.y + 12, bug.x, bug.y + 34, 3, [0.86, 0.95, 0.72, 1]);
      renderer.circle(bug.x, bug.y + 42, 10, [0.94, 0.38, 0.58, 1], 12);
    }
  }
}

function drawParticles() {
  for (const p of game.particles) {
    renderer.circle(p.x, p.y, p.size, [p.color[0], p.color[1], p.color[2], clamp(p.life * 2.5, 0, 1)], 8);
  }
}

function rectsOverlap(a, b) {
  const ax = a.x - (a.w || 0) / 2;
  const ay = a.y - (a.h || 0) / 2;
  const bx = b.x - (b.w || 0) / 2;
  const by = b.y - (b.h || 0) / 2;
  return ax < bx + b.w && ax + a.w > bx && ay < by + b.h && ay + a.h > by;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function fitCanvas() {
  const ratio = devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function createRenderer(context) {
  const vertex = `
    attribute vec2 a_position;
    attribute vec4 a_color;
    uniform vec2 u_resolution;
    varying vec4 v_color;
    void main() {
      vec2 zeroToOne = a_position / u_resolution;
      vec2 clip = zeroToOne * 2.0 - 1.0;
      gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
      v_color = a_color;
    }
  `;
  const fragment = `
    precision mediump float;
    varying vec4 v_color;
    void main() {
      gl_FragColor = v_color;
    }
  `;

  const program = makeProgram(context, vertex, fragment);
  const position = context.getAttribLocation(program, "a_position");
  const color = context.getAttribLocation(program, "a_color");
  const resolution = context.getUniformLocation(program, "u_resolution");
  const buffer = context.createBuffer();
  const vertices = [];

  context.useProgram(program);
  context.bindBuffer(context.ARRAY_BUFFER, buffer);
  context.enableVertexAttribArray(position);
  context.enableVertexAttribArray(color);
  context.vertexAttribPointer(position, 2, context.FLOAT, false, 24, 0);
  context.vertexAttribPointer(color, 4, context.FLOAT, false, 24, 8);
  context.enable(context.BLEND);
  context.blendFunc(context.SRC_ALPHA, context.ONE_MINUS_SRC_ALPHA);

  function push(x, y, c) {
    vertices.push(x, y, c[0], c[1], c[2], c[3]);
  }

  function tri(a, b, c, colorValue) {
    push(a[0], a[1], colorValue);
    push(b[0], b[1], colorValue);
    push(c[0], c[1], colorValue);
  }

  return {
    begin(top, bottom) {
      vertices.length = 0;
      context.viewport(0, 0, canvas.width, canvas.height);
      context.clearColor(top[0], top[1], top[2], 1);
      context.clear(context.COLOR_BUFFER_BIT);
      this.rect(0, 0, WORLD.w, WORLD.h / 2, top);
      this.rect(0, WORLD.h / 2, WORLD.w, WORLD.h / 2, bottom);
    },
    rect(x, y, w, h, c) {
      tri([x, y], [x + w, y], [x, y + h], c);
      tri([x + w, y], [x + w, y + h], [x, y + h], c);
    },
    circle(x, y, r, c, segments = 18) {
      for (let i = 0; i < segments; i += 1) {
        const a = (i / segments) * Math.PI * 2;
        const b = ((i + 1) / segments) * Math.PI * 2;
        tri([x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(b) * r, y + Math.sin(b) * r], c);
      }
    },
    line(x1, y1, x2, y2, width, c) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = Math.hypot(dx, dy) || 1;
      const nx = (-dy / length) * width * 0.5;
      const ny = (dx / length) * width * 0.5;
      tri([x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x2 - nx, y2 - ny], c);
      tri([x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], c);
    },
    flush() {
      context.useProgram(program);
      context.uniform2f(resolution, WORLD.w, WORLD.h);
      context.bindBuffer(context.ARRAY_BUFFER, buffer);
      context.bufferData(context.ARRAY_BUFFER, new Float32Array(vertices), context.DYNAMIC_DRAW);
      context.drawArrays(context.TRIANGLES, 0, vertices.length / 6);
    }
  };
}

function makeProgram(context, vertexSource, fragmentSource) {
  const vertex = makeShader(context, context.VERTEX_SHADER, vertexSource);
  const fragment = makeShader(context, context.FRAGMENT_SHADER, fragmentSource);
  const program = context.createProgram();
  context.attachShader(program, vertex);
  context.attachShader(program, fragment);
  context.linkProgram(program);
  if (!context.getProgramParameter(program, context.LINK_STATUS)) {
    throw new Error(context.getProgramInfoLog(program) || "Unable to link WebGL program");
  }
  return program;
}

function makeShader(context, type, source) {
  const shader = context.createShader(type);
  context.shaderSource(shader, source);
  context.compileShader(shader);
  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    throw new Error(context.getShaderInfoLog(shader) || "Unable to compile WebGL shader");
  }
  return shader;
}
