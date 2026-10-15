// ── Ícones pixel art feitos em código ───────────────────────────────────────
// Cada ícone é uma grade 16×16 de caracteres — só o PREENCHIMENTO, '.' = vazio —
// desenhada à mão ou gerada por matemática. Um pipeline único faz o resto:
// contorno automático de 1px (4-vizinhança), centralização numa grade 18×18 e
// SVG com crispEdges. É o pipeline único que dá a consistência (mesma paleta,
// mesmo contorno, mesma grade em todos); por isso nenhum ícone traz contorno
// desenhado, e 'k' dentro da grade é só detalhe interno (fechadura, pupila).
// Cada ícone vira um data URI cacheado: uma <img> por ícone, não centenas de
// <rect> no DOM.

type Grid = string[][];

const PAL: Record<string, string> = {
  k: '#1b1530', // contorno e detalhe escuro
  w: '#ffffff',
  h: '#d3d9f2', // sombra do branco
  r: '#ff4d5e',
  R: '#ffa3ad',
  d: '#c81e3c',
  x: '#ff9a3c', // laranja (chama)
  p: '#b45cf0', // elixir
  l: '#ecd2ff',
  q: '#7a2fb8',
  g: '#e4f5ff', // vidro
  G: '#a9d3ee',
  c: '#d39a5c', // rolha / cabo
  C: '#94612f',
  y: '#ffd34d', // ouro
  Y: '#fff1a8',
  o: '#e8951f',
  s: '#c3ccd6', // aço
  S: '#8792a0',
  i: '#f0f4f8',
  e: '#6cc04a', // folha
  f: '#b4ea86',
  E: '#3f8a2e',
  t: '#47c9c6', // íris
  u: '#b9f0ee',
  T: '#23807e',
  b: '#8fb0d8', // novelo
  v: '#dde9f8',
  B: '#5a7fb0',
  j: '#4fb3ff', // água
  J: '#2a78c2',
  n: '#ece8ff', // "z" do sono
  a: '#ff9ab2', // arranhão
  z: '#b3aec4', // rato
  Z: '#77718f',
  P: '#ffb3c6',
};

const N = 16;
const blank = (): Grid => Array.from({ length: N }, () => Array<string>(N).fill('.'));
const rows = (r: string[]): Grid => {
  const g = r.map((row) => row.padEnd(N, '.').slice(0, N).split(''));
  while (g.length < N) g.push(Array<string>(N).fill('.'));
  return g;
};
const put = (g: Grid, x: number, y: number, c: string) => {
  if (x >= 0 && x < N && y >= 0 && y < N) g[y][x] = c;
};

// ── desenhados à mão ─────────────────────────────────────────────────────────

const HEART = [
  '................',
  '..rrrr....rrrr..',
  '.rRRrrr..rrrrrr.',
  '.rRrrrrrrrrrrrr.',
  '.rRrrrrrrrrrrrr.',
  '.rrrrrrrrrrrrdr.',
  '..rrrrrrrrrrdr..',
  '...rrrrrrrrdr...',
  '....rrrrrrdr....',
  '.....rrrrdr.....',
  '......rrdr......',
  '.......rr.......',
];

const FLASK = [
  '......cccc......',
  '.....cccccC.....',
  '.....CCCCCC.....',
  '......gggG......',
  '......gggG......',
  '.....ggggGG.....',
  '...gggggggggG...',
  '..wpppppppppqq..',
  '.wpplppppppppqq.',
  '.wpppppplpppppq.',
  '.pppplpppppppqq.',
  '.ppppppppppppqq.',
  '..pppppppppqqq..',
  '...qqqqqqqqqq...',
];

const LOCK_BODY = [
  '.YYYYYYYYYYYYYo.',
  '.Yyyyyyyyyyyyyo.',
  '.Yyyyyykkyyyyyo.',
  '.Yyyyyykkyyyyyo.',
  '.yyyyyykkyyyyyo.',
  '.yyyyyyyyyyyyyo.',
  '.oooooooooooooo.',
];

const LOCK = [
  '....ssssssss....',
  '...ssiiiiiiSs...',
  '...ss......Ss...',
  '...ss......Ss...',
  '...ss......Ss...',
  '...ss......Ss...',
  ...LOCK_BODY,
];

// aberto: a perna esquerda da alça sai da trava e a alça sobe
const UNLOCK = [
  '....ssssssss....',
  '...ssiiiiiiSs...',
  '...ss......Ss...',
  '...ss......Ss...',
  '...........Ss...',
  '...........Ss...',
  '...........Ss...',
  ...LOCK_BODY,
];

const PAW = [
  '....www..www....',
  '....www..www....',
  '....wwh..wwh....',
  'www.whh..whh.www',
  'www..........www',
  'wwh..........wwh',
  'whh...wwww...whh',
  '.....wwwwww.....',
  '....wwwwwwww....',
  '...wwwwwwwwww...',
  '...wwwwwwwwwh...',
  '...wwwwwwwwhh...',
  '....wwwwwhhh....',
  '.....hhhhhh.....',
];

const STAR = [
  '.......yy.......',
  '.......Yy.......',
  '......YYyo......',
  '......Yyyo......',
  '.YYYYYYyyyyyyyo.',
  '..Yyyyyyyyyyyo..',
  '...Yyyyyyyyyo...',
  '....yyyyyyyo....',
  '....yyyyyyyo....',
  '...yyyo..yyyo...',
  '..yyyo....yyyo..',
  '..yyo......yyo..',
];

const CROWN = [
  '.Y.....YY.....Y.',
  '.yy...yyyy...yy.',
  '.yyy.yyyyyy.yyy.',
  '.yyyyyyyyyyyyyy.',
  '.YYYYYYYYYYYYYo.',
  '.yyrryyttyyrryo.',
  '.yyddyyTTyyddyo.',
  '.yyyyyyyyyyyyyo.',
  '.oooooooooooooo.',
];

const MOUSE = [
  '..........zz....',
  '.........zPPz...',
  '.........zPPz...',
  '......zzzzzzz...',
  '....zzzzzzzzkz..',
  '..zzzzzzzzzzzzzP',
  '.zzzzzzzzzzzzzz.',
  '.zzzzzzzzzzzzz..',
  '.ZzzzzzzzzzzzZ..',
  'Z.ZZZZZZZZZZZ...',
  'Z..h......h.....',
  '.Z..............',
];

const TRASH = [
  '......ssss......',
  '......s..s......',
  '..iiiiiiiiiiii..',
  '.ssssssssssssss.',
  '.SSSSSSSSSSSSSS.',
  '..siSsiSsiSsiS..',
  '..siSsiSsiSsiS..',
  '..siSsiSsiSsiS..',
  '..siSsiSsiSsiS..',
  '..siSsiSsiSsiS..',
  '...siSsiSsiSs...',
  '...SSSSSSSSSS...',
];

const BULB = [
  '.....yyyyyy.....',
  '....yYYyyyyy....',
  '...yYYyyyyyyo...',
  '...yYyyyyyyyo...',
  '...yYyyyyyyyo...',
  '...yyyyyyyyyo...',
  '....yyyyyyyo....',
  '.....yyyyyo.....',
  '.....yyyyyo.....',
  '.....ssssss.....',
  '.....SSSSSS.....',
  '.....ssssss.....',
  '......SSSS......',
];

const FLAME = [
  '.......r........',
  '......rr........',
  '......rrr.......',
  '.....rrxrr......',
  '.....rxxrr...r..',
  '....rrxxxrr..rr.',
  '....rxxyxxrrrr..',
  '...rrxyyyxxrrr..',
  '...rxxyYyyxxrr..',
  '..rrxyyYYyyxxr..',
  '..rxxyyYYYyyxr..',
  '..rxxyyYYYyyxr..',
  '..rrxyyyyyyxrr..',
  '...rrxxyyxxrr...',
  '....rrrxxrrr....',
  '......rrrr......',
];

const DROP = [
  '.......jj.......',
  '......jjjj......',
  '......jjjj......',
  '.....jvjjjj.....',
  '....jvvjjjjj....',
  '....jvjjjjjj....',
  '...jvvjjjjjjj...',
  '...jvjjjjjjjJ...',
  '...jjjjjjjjjJ...',
  '...jjjjjjjjJJ...',
  '....jjjjjjJJ....',
  '.....JJJJJJ.....',
];

const BOLT = [
  '........yyyyy...',
  '.......yyyyy....',
  '......yYyyy.....',
  '.....yYyyy......',
  '....yYyyyyyyy...',
  '...yyyyyyyyyy...',
  '........yyyy....',
  '.......yyyy.....',
  '......yyyo......',
  '.....yyo........',
  '....yo..........',
  '...y............',
];

const TROPHY = [
  '..YYYYYYYYYYYY..',
  'yyYyyyyyyyyyyoyy',
  'y.Yyyyyyyyyyyo.y',
  'y.Yyyyyyyyyyyo.y',
  '.yYyyyyyyyyyyoy.',
  '..Yyyyyyyyyyyo..',
  '...yyyyyyyyyo...',
  '....yyyyyyyo....',
  '......yyoo......',
  '......yyoo......',
  '.....yyyyoo.....',
  '....cccccccC....',
  '....cccccccC....',
  '...CCCCCCCCCC...',
];

const GHOST = [
  '.....wwwwww.....',
  '...wwwwwwwwww...',
  '..wwwwwwwwwwww..',
  '.wwwwwwwwwwwwwh.',
  '.wwwkkwwwwkkwwh.',
  '.wwwkkwwwwkkwwh.',
  '.wwwwwwwwwwwwwh.',
  '.wwwwwwkkwwwwwh.',
  '.wwwwwwkkwwwwwh.',
  '.wwwwwwwwwwwwwh.',
  '.wwwwwwwwwwwwhh.',
  '.wwwwwwwwwwwwhh.',
  '.wwww.wwww.wwhh.',
  '..ww...ww...wh..',
];

const SKULL = [
  '....wwwwwwww....',
  '..wwwwwwwwwwww..',
  '.wwwwwwwwwwwwwh.',
  '.wwwwwwwwwwwwwh.',
  '.wwkkkwwwwkkkwh.',
  '.wwkkkwwwwkkkwh.',
  '.wwkkkwwwwkkkwh.',
  '.wwwwwwkkwwwwwh.',
  '..wwwwwkkwwwwh..',
  '...wwwwwwwwwh...',
  '...wkwkwkwkwh...',
  '....hhhhhhhh....',
];

/** Caixa de papelão fechada, com a fita no meio (o prêmio da rodada PvE). */
const BOX = [
  '.CCCCCCCCCCCCCC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.CCCCCCYYCCCCCC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.ccccccYYcccccC.',
  '.CCCCCCCCCCCCCC.',
];

const UP = [
  '.......ee.......',
  '......feee......',
  '.....feeeee.....',
  '....feeeeeee....',
  '...feeeeeeeee...',
  '..feeeeeeeeeee..',
  '.....feeeeE.....',
  '.....feeeeE.....',
  '.....feeeeE.....',
  '.....feeeeE.....',
  '.....EEEEEE.....',
];

/** Ampulheta (aguardando): areia caindo do bojo de cima para o de baixo. */
const HOURGLASS = [
  '..CCCCCCCCCCCC..',
  '...gggggggggG...',
  '...gyyyyyyyyG...',
  '....gyyyyyyG....',
  '.....gyyyyG.....',
  '......gyyG......',
  '.......yo.......',
  '......gyoG......',
  '.....gggyoG.....',
  '....ggggyogG....',
  '...gggyyyyogG...',
  '...gyyyyyyyoG...',
  '..CCCCCCCCCCCC..',
];

/** Voltar: seta grossa para a esquerda. */
const BACK = [
  '.....w..........',
  '....ww..........',
  '...www..........',
  '..wwwwwwwwwwwww.',
  '.wwwwwwwwwwwwww.',
  '.hhhhhhhhhhhhhh.',
  '..hhhhhhhhhhhhh.',
  '...hhh..........',
  '....hh..........',
  '.....h..........',
];

// ── gerados por matemática ───────────────────────────────────────────────────

/** Visto (pronto): o ✓ verde de 3px, com a perna longa subindo à direita. */
function check(): Grid {
  const g = blank();
  const segs: [number, number, number, number][] = [
    [2.5, 8.5, 6.5, 12.5],
    [6.5, 12.5, 13.5, 3.5],
  ];
  const dist = (px: number, py: number, [x1, y1, x2, y2]: [number, number, number, number]) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.min(...segs.map((s) => dist(x + 0.5, y + 0.5, s)));
      if (d <= 1.55) g[y][x] = y > 10 ? 'E' : 'e';
    }
  return g;
}

function yarn(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (Math.hypot(x + 0.5 - 7.5, y + 0.5 - 7.5) > 6.4) continue;
      const dark = x + y > 16;
      g[y][x] = (x - y + 32) % 4 === 0 ? (dark ? 'b' : 'v') : dark ? 'B' : 'b';
    }
  for (const [x, y] of [[12, 13], [13, 14], [14, 14], [15, 15]]) put(g, x, y, 'v'); // fio solto
  return g;
}

function claws(): Grid {
  const g = blank();
  for (let j = 0; j < 3; j++)
    for (let y = 1; y < 15; y++) {
      const t = (y + 0.5 - 1) / 14;
      const cx = 7.4 + 3.6 * j - 6 * t; // topo à direita → base à esquerda
      const w = 0.7 + 1.9 * Math.sin(Math.PI * t); // afina nas pontas
      for (let x = 0; x < N; x++) {
        const off = x + 0.5 - cx;
        if (Math.abs(off) <= w / 2) g[y][x] = off > 0.25 ? 'a' : 'w';
      }
    }
  return g;
}

function leaf(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5 - 8.5;
      const py = y + 0.5 - 7.5;
      const u = (px - py) / Math.SQRT2; // ao longo da folha
      const v = (px + py) / Math.SQRT2; // através
      const L = 7;
      if (Math.abs(u) > L) continue;
      const hw = 3.4 * (1 - (u / L) ** 2);
      if (Math.abs(v) > hw) continue;
      let ch = 'e';
      if (v < -hw * 0.4) ch = 'f';
      if (v > hw * 0.45) ch = 'E';
      if (Math.abs(v) < 0.5 && u < L - 1.5) ch = 'E'; // nervura
      g[y][x] = ch;
    }
  put(g, 1, 13, 'E'); // talo
  put(g, 0, 14, 'E');
  return g;
}

function eye(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5 - 8;
      const py = y + 0.5 - 9;
      const hw = 4 * (1 - (px / 7.8) ** 2); // meia-altura da amêndoa
      if (Math.abs(px) > 7.8 || Math.abs(py) > hw) continue;
      let ch = py > hw * 0.5 ? 'h' : 'w';
      const d = Math.hypot(px, py);
      if (d < 3.2) ch = d < 1.3 ? 'k' : py > 0.9 ? 'T' : 't';
      g[y][x] = ch;
    }
  put(g, 6, 7, 'u'); // brilho na íris
  for (let x = 3; x <= 12; x++) put(g, x, 2, 'T'); // sobrancelha egípcia
  put(g, 12, 3, 'T');
  return g;
}

function moon(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (Math.hypot(px - 7, py - 9) > 6.4 || Math.hypot(px - 10.2, py - 6.6) <= 5.3) continue;
      g[y][x] = px < 3.2 ? 'Y' : py > 13 ? 'o' : 'y';
    }
  for (const [x, y] of [[12, 0], [13, 0], [14, 0], [15, 0], [14, 1], [13, 2], [12, 3], [13, 3], [14, 3], [15, 3]]) put(g, x, y, 'n');
  return g;
}

function reroll(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - 8;
      const dy = y + 0.5 - 8;
      const d = Math.hypot(dx, dy);
      if (d < 4.3 || d > 6.5) continue;
      const a = (Math.atan2(dy, dx) * 180) / Math.PI;
      if ((a > 12 && a < 42) || (a > -168 && a < -138)) continue; // vãos antes das setas
      g[y][x] = dy > 0 ? 'h' : 'w';
    }
  // pontas de seta no sentido horário: a da direita aponta para baixo, a da esquerda para cima
  const tri = (cx: number, row0: number, dir: number, ch: string) => {
    for (let k = 0; k < 4; k++) for (let x = cx - (3 - k); x <= cx + (3 - k); x++) put(g, x, row0 + dir * k, ch);
  };
  tri(12, 6, +1, 'w');
  tri(3, 9, -1, 'h');
  return g;
}

function speaker(on: boolean): Grid {
  const g = blank();
  // [linha, x inicial] do cone + caixa; o lado direito é sempre a coluna 9
  const span: [number, number][] = [[2, 8], [3, 7], [4, 6], [5, 5], [6, 1], [7, 1], [8, 1], [9, 1], [10, 5], [11, 6], [12, 7], [13, 8]];
  for (const [y, x0] of span) for (let x = x0; x <= 9; x++) put(g, x, y, y > 8 ? 'h' : 'w');
  if (on) {
    for (const [x, y] of [[11, 5], [12, 6], [12, 7], [12, 8], [12, 9], [11, 10]]) put(g, x, y, 'w');
    for (const [x, y] of [[13, 2], [14, 3], [14, 4], [15, 5], [15, 6], [15, 7], [15, 8], [15, 9], [15, 10], [14, 11], [14, 12], [13, 13]]) put(g, x, y, 'w');
  } else {
    for (let i = 0; i < 5; i++) {
      put(g, 11 + i, 5 + i, 'r');
      put(g, 15 - i, 5 + i, 'r');
    }
  }
  return g;
}

/** X de fechar: duas diagonais de 3px, com a metade de baixo na sombra. */
function close(): Grid {
  const g = blank();
  for (let y = 2; y < 14; y++)
    for (let x = 2; x < 14; x++)
      if (Math.abs(x - y) <= 1 || Math.abs(x + y - 15) <= 1) g[y][x] = y > 8 ? 'h' : 'w';
  return g;
}

/** Globo (jogar online): mar azul com três manchas de terra, sombra embaixo à direita. */
function globe(): Grid {
  const g = blank();
  const R = 6.8;
  const land: [number, number, number][] = [
    [-2.4, -2.6, 2.7],
    [2.8, 1.4, 2.5],
    [-3.6, 3.4, 1.7],
    [3.4, -4.6, 1.4],
  ];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5 - 8;
      const py = y + 0.5 - 8;
      if (Math.hypot(px, py) > R) continue;
      const isLand = land.some(([cx, cy, r]) => Math.hypot(px - cx, py - cy) < r);
      const shade = px + py > 3.5;
      g[y][x] = isLand ? (shade ? 'E' : 'e') : shade ? 'J' : 'j';
    }
  for (const [x, y] of [[4, 3], [3, 4], [3, 5]]) put(g, x, y, 'v'); // brilho
  return g;
}

/** Alvo (alcance): anéis vermelho e branco, sombra embaixo à direita. */
function target(): Grid {
  const g = blank();
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const px = x + 0.5 - 8;
      const py = y + 0.5 - 8;
      const d = Math.hypot(px, py);
      if (d > 6.7) continue;
      const red = Math.floor(d / 2.25) % 2 === 0;
      const shade = px + py > 4;
      g[y][x] = red ? (shade ? 'd' : 'r') : shade ? 'h' : 'w';
    }
  return g;
}

function swords(): Grid {
  const g = blank();
  const sword = (flip: boolean) => {
    const X = (x: number) => (flip ? 15 - x : x);
    for (let i = 0; i <= 8; i++) {
      put(g, X(5 + i), 10 - i, flip ? 's' : 'i'); // lâmina de 2px: a face clara vira com o espelho
      put(g, X(6 + i), 10 - i, flip ? 'i' : 's');
    }
    put(g, X(14), 1, 's'); // ponta
    for (const [x, y] of [[3, 8], [4, 9], [7, 11], [8, 12]]) put(g, X(x), y, 'y'); // guarda
    put(g, X(4), 11, 'c'); // cabo
    put(g, X(3), 12, 'C');
    put(g, X(2), 13, 'y'); // pomo
  };
  sword(false);
  sword(true);
  return g;
}

const ICONS = {
  heart: () => rows(HEART),
  elixir: () => rows(FLASK),
  lock: () => rows(LOCK),
  unlock: () => rows(UNLOCK),
  paw: () => rows(PAW),
  star: () => rows(STAR),
  reroll,
  soundOn: () => speaker(true),
  soundOff: () => speaker(false),
  bulb: () => rows(BULB),
  swords,
  flame: () => rows(FLAME),
  drop: () => rows(DROP),
  bolt: () => rows(BOLT),
  close,
  globe,
  trophy: () => rows(TROPHY),
  ghost: () => rows(GHOST),
  skull: () => rows(SKULL),
  box: () => rows(BOX),
  up: () => rows(UP),
  target,
  check,
  hourglass: () => rows(HOURGLASS),
  back: () => rows(BACK),
  // traits
  trash: () => rows(TRASH),
  leaf,
  crown: () => rows(CROWN),
  eye,
  claws,
  yarn,
  mouse: () => rows(MOUSE),
  moon,
} satisfies Record<string, () => Grid>;

export type IconName = keyof typeof ICONS;

// ── pipeline: contorno automático → centraliza → SVG ─────────────────────────

function outline(g: Grid): Grid {
  const H = g.length + 2;
  const W = g[0].length + 2;
  const src = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => g[y - 1]?.[x - 1] ?? '.'));
  const filled = (x: number, y: number) => (src[y]?.[x] ?? '.') !== '.';
  return src.map((row, y) =>
    row.map((ch, x) =>
      ch !== '.' ? ch : filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1) ? 'k' : '.',
    ),
  );
}

function center(g: Grid): Grid {
  const H = g.length;
  const W = g[0].length;
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  g.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c === '.') return;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }),
  );
  const dx = Math.floor((W - (x1 - x0 + 1)) / 2) - x0;
  const dy = Math.floor((H - (y1 - y0 + 1)) / 2) - y0;
  const out: Grid = Array.from({ length: H }, () => Array<string>(W).fill('.'));
  g.forEach((row, y) => row.forEach((c, x) => c !== '.' && (out[y + dy][x + dx] = c)));
  return out;
}

/** Um <path> por cor, com uma corrida horizontal por segmento — compacto e nítido. */
function toSvg(g: Grid): string {
  const paths = new Map<string, string>();
  g.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      if (ch === '.') {
        x++;
        continue;
      }
      let x2 = x;
      while (row[x2 + 1] === ch) x2++;
      paths.set(ch, (paths.get(ch) ?? '') + `M${x} ${y}h${x2 - x + 1}v1h-${x2 - x + 1}z`);
      x = x2 + 1;
    }
  });
  const body = [...paths].map(([ch, d]) => `<path fill="${PAL[ch]}" d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g[0].length} ${g.length}" shape-rendering="crispEdges">${body}</svg>`;
}

const cache = new Map<IconName, string>();

/** Data URI do ícone (gerado uma vez e reaproveitado). */
export function iconUrl(name: IconName): string {
  let url = cache.get(name);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(toSvg(center(outline(ICONS[name]()))))}`;
    cache.set(name, url);
  }
  return url;
}

/** Grades desenhadas à mão com linha fora de 16 colunas (para checagem em dev). */
export function badIconRows(): string[] {
  const hand: Record<string, string[]> = {
    HEART, FLASK, LOCK, UNLOCK, PAW, STAR, CROWN, MOUSE, TRASH, BULB, FLAME, DROP, BOLT, TROPHY, GHOST, SKULL, BOX, UP,
    HOURGLASS, BACK,
  };
  return Object.entries(hand).flatMap(([k, r]) => r.flatMap((row, i) => (row.length === N ? [] : [`${k}[${i}]=${row.length}`])));
}

const TRAIT_ICON: Record<string, IconName> = {
  rua: 'trash',
  selvagem: 'leaf',
  burgues: 'crown',
  mistico: 'eye',
  arranhador: 'claws',
  bola_de_pelo: 'yarn',
  cacador: 'mouse',
  dorminhoco: 'moon',
};

/** Ícone do trait; trait sem ícone próprio cai na pata. */
export const traitIcon = (traitId: string): IconName => TRAIT_ICON[traitId] ?? 'paw';
