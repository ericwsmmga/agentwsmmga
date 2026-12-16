import { useEffect, useMemo, useRef, useState } from 'react';
import type { NodeStatus, SessionSummary, TreeNode } from './api';
import { Card, NodeDetails, PackBadge, StatusBadge, sessionLabel, shortName, shortPath } from './ui';

/*
 * Sala isométrica em pixel art: cada chat, skill e subagente vira um personagem.
 * Tudo é desenhado aqui mesmo (sem imagens): chão, paredes, móveis e sprites 12x16.
 * A sala tem uma ala de software (esquerda), uma de games (direita) e o corredor
 * central, onde fica a mesa de cada chat. Só visualização: nada aqui altera os agentes.
 */

const COLS = 14;
const ROWS = 10;
const WALL = 70;
const PAD = 8;
const OX = ROWS * 16 + PAD;
const OY = WALL + PAD + 10;
const BASE_W = OX + COLS * 16 + PAD;
const BASE_H = OY + (COLS + ROWS) * 8 + 14;

type Pt = { x: number; y: number };

function iso(x: number, y: number, z = 0): Pt {
  return { x: OX + (x - y) * 16, y: OY + (x + y) * 8 - z };
}

/* ---------- Layout: mesas e pontos de visita ---------- */

const DESK_W = 1.2;
const DESK_D = 0.7;
const SLOTS = {
  software: [[1.3, 2], [3.8, 2], [1.3, 4], [3.8, 4], [1.3, 6], [3.8, 6], [1.3, 8], [3.8, 8]],
  games: [[8.6, 2], [11.1, 2], [8.6, 4], [11.1, 4], [8.6, 6], [11.1, 6], [8.6, 8], [11.1, 8]],
  chat: [[6.4, 2.5], [6.4, 5], [6.4, 7.5]]
} as const;

const POIS: { id: string; at: Pt; icon: string }[] = [
  { id: 'café', at: { x: 1.4, y: 1.1 }, icon: '☕' },
  { id: 'quadro', at: { x: 7, y: 0.9 }, icon: '✎' },
  { id: 'água', at: { x: 12.6, y: 1.1 }, icon: '💧' },
  { id: 'fliperama', at: { x: 12.8, y: 5.6 }, icon: '🕹' },
  { id: 'servidor', at: { x: 1.0, y: 9.2 }, icon: '⚙' }
];

/* ---------- Sprites ---------- */

const HEAD = [
  '....HHHH....',
  '...HHHHHH...',
  '..HHHHHHHH..',
  '..HSSSSSSH..',
  '..SSESSESS..',
  '..SSSSSSSS..',
  '...SSSSSS...',
  '....SSSS....'
];
const CAP_HEAD = [
  '....CCCC....',
  '...CCCCCC...',
  '..CCCCCCCCC.',
  '..HSSSSSSH..',
  '..SSESSESS..',
  '..SSSSSSSS..',
  '...SSSSSS...',
  '....SSSS....'
];
const PHONES_HEAD = [
  '....HHHH....',
  '...HKKKKH...',
  '..HKHHHHKH..',
  '..KSSSSSSK..',
  '..KSESSESK..',
  '..SSSSSSSM..',
  '...SSSSSSM..',
  '....SSSS....'
];
const TORSO = [
  '..TTTTTTTT..',
  '.TTTTTTTTTT.',
  '.STTTTTTTTS.',
  '.STTTTTTTTS.'
];
const TORSO_TYPE = [
  '..TTTTTTTT..',
  '.TTTTTTTTTT.',
  'STTTTTTTTTTS',
  '..TTTTTTTT..'
];
const LEGS = {
  idle: ['..PPPPPPPP..', '..PPP..PPP..', '..PPP..PPP..', '..BBB..BBB..'],
  walk1: ['..PPPPPPPP..', '..PPP..PPP..', '..BBB..PPP..', '.......BBB..'],
  walk2: ['..PPPPPPPP..', '..PPP..PPP..', '..PPP..BBB..', '..BBB.......']
};

type Frame = 'idle' | 'walk1' | 'walk2' | 'type1' | 'type2';
type Look = { hair: string; skin: string; shirt: string; pants: string; cap: string; variant: 'skill' | 'sub' | 'chat' };

const HAIRS = ['#2b1d14', '#5b3a1e', '#c58b3c', '#e8d07a', '#7a2f1e', '#1d1d24', '#b8b8c8', '#3d6fb5'];
const SKINS = ['#f2c9a0', '#e0a878', '#c58a5c', '#8d5a3b', '#f6d7bd'];
const SHIRTS = ['#e0604a', '#4fb286', '#e3b23c', '#7f6bd6', '#3fa7c9', '#d65c9c', '#8fb34a'];
const PACK_SHIRT: Record<string, string> = { software: '#3b82f6', games: '#c04fd0' };

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function lookFor(name: string, pack: string, variant: Look['variant']): Look {
  const h = hash(name);
  const packColor = PACK_SHIRT[pack] ?? '#71717a';
  return {
    hair: HAIRS[h % HAIRS.length],
    skin: SKINS[(h >> 4) % SKINS.length],
    shirt: variant === 'skill' ? packColor : variant === 'chat' ? '#f97316' : SHIRTS[(h >> 8) % SHIRTS.length],
    pants: ['#2a3550', '#3a3a44', '#4a3528'][(h >> 12) % 3],
    cap: packColor,
    variant
  };
}

const spriteCache = new Map<string, HTMLCanvasElement>();

function sprite(look: Look, frame: Frame): HTMLCanvasElement {
  const key = `${Object.values(look).join(',')}|${frame}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  const head = look.variant === 'sub' ? CAP_HEAD : look.variant === 'chat' ? PHONES_HEAD : HEAD;
  const torso = frame.startsWith('type') ? TORSO_TYPE : TORSO;
  const legs = frame === 'walk1' ? LEGS.walk1 : frame === 'walk2' ? LEGS.walk2 : LEGS.idle;
  const rows = [...head, ...torso, ...legs];
  if (frame === 'type2') rows[10] = '.TTTTTTTTTT.';
  const palette: Record<string, string> = {
    H: look.hair, S: look.skin, E: '#1b1b22', T: look.shirt, P: look.pants, B: '#24242c', C: look.cap, K: '#3a3a46', M: '#3a3a46'
  };
  const canvas = document.createElement('canvas');
  canvas.width = 14;
  canvas.height = rows.length + 2;
  const ctx = canvas.getContext('2d')!;
  // Contorno escuro de 1 px em volta da silhueta, para ler bem sobre qualquer chão.
  ctx.fillStyle = '#14141b';
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillRect(x + 1 + dx, y + 1 + dy, 1, 1);
  }));
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    ctx.fillStyle = palette[c];
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }));
  spriteCache.set(key, canvas);
  return canvas;
}

/* ---------- Desenho do cenário ---------- */

function poly(ctx: CanvasRenderingContext2D, pts: Pt[], fill: string, stroke?: string) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + amount))));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/** Caixa isométrica: posição e tamanho em tiles; z e altura em pixels. */
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, z: number, h: number, color: string) {
  poly(ctx, [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], shade(color, -0.25));
  poly(ctx, [iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x + w, y, z + h)], shade(color, -0.45));
  poly(ctx, [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], color);
}

function drawRoom(ctx: CanvasRenderingContext2D, t: number) {
  // Paredes do fundo.
  poly(ctx, [iso(0, 0), iso(0, ROWS), iso(0, ROWS, WALL), iso(0, 0, WALL)], '#3d4a66');
  poly(ctx, [iso(0, 0), iso(COLS, 0), iso(COLS, 0, WALL), iso(0, 0, WALL)], '#4a5877');
  poly(ctx, [iso(0, 0, WALL), iso(COLS, 0, WALL), iso(COLS, 0, WALL + 4), iso(0, 0, WALL + 4)], '#2c3650');
  poly(ctx, [iso(0, 0, WALL), iso(0, ROWS, WALL), iso(0, ROWS, WALL + 4), iso(0, 0, WALL + 4)], '#262f45');
  // Janelas com céu, uma em cada ala.
  for (const [a, b] of [[2.2, 4.6], [9.4, 11.8]]) {
    poly(ctx, [iso(a, 0, 28), iso(b, 0, 28), iso(b, 0, 58), iso(a, 0, 58)], '#202a40');
    poly(ctx, [iso(a + 0.15, 0, 31), iso(b - 0.15, 0, 31), iso(b - 0.15, 0, 55), iso(a + 0.15, 0, 55)], '#7cc4e8');
    const mid = (a + b) / 2;
    poly(ctx, [iso(mid - 0.05, 0, 31), iso(mid + 0.05, 0, 31), iso(mid + 0.05, 0, 55), iso(mid - 0.05, 0, 55)], '#202a40');
  }
  // Placas das alas.
  ctx.font = '700 7px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  for (const [x, label, color] of [[3.4, 'SOFTWARE', '#3b82f6'], [10.6, 'GAMES', '#c04fd0']] as const) {
    const p = iso(x, 0, 66);
    ctx.fillStyle = color;
    ctx.fillRect(p.x - 24, p.y - 1, 48, 10);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, p.x, p.y + 6.5);
  }
  // Quadro branco no meio da parede.
  poly(ctx, [iso(6.1, 0, 22), iso(7.9, 0, 22), iso(7.9, 0, 50), iso(6.1, 0, 50)], '#e8ecf2', '#9aa3b5');
  ctx.strokeStyle = '#d0505a';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  const q = iso(6.4, 0, 40);
  ctx.moveTo(q.x, q.y);
  for (let i = 1; i <= 6; i++) {
    const r = iso(6.4 + i * 0.2, 0, 40 + Math.sin(i * 1.7) * 6);
    ctx.lineTo(r.x, r.y);
  }
  ctx.stroke();

  // Chão de madeira em xadrez, com tapetes por ala.
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      const rug = y >= 1 && y <= 9 && (x >= 1 && x <= 5 ? 'software' : x >= 8 && x <= 12 ? 'games' : '');
      const color = rug === 'software' ? ((x + y) % 2 ? '#2f4a7a' : '#34507f')
        : rug === 'games' ? ((x + y) % 2 ? '#5e2f70' : '#663577')
        : (x + y) % 2 ? '#b98b5e' : '#c39567';
      poly(ctx, [iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)], color);
    }
  }
  // Rodapé.
  poly(ctx, [iso(0, 0), iso(COLS, 0), iso(COLS, 0, 3), iso(0, 0, 3)], '#2a3348');
  poly(ctx, [iso(0, 0), iso(0, ROWS), iso(0, ROWS, 3), iso(0, 0, 3)], '#232b3d');
  // Luz piscando nos servidores (desenhados como objeto, aqui só o tempo).
  void t;
}

type Obj = { key: number; draw: (ctx: CanvasRenderingContext2D) => void };

function furniture(t: number, desks: Desk[]): Obj[] {
  const objs: Obj[] = [];
  for (const desk of desks) {
    const { x, y } = desk;
    objs.push({
      key: x + DESK_W + y + DESK_D,
      draw: ctx => {
        box(ctx, x, y, DESK_W, DESK_D, 0, 11, desk.kind === 'chat' ? '#8a6a4a' : desk.worktree ? '#7c5cc4' : '#a07850');
        // Notebook aberto, de costas para a câmera.
        // Notebook no canto da mesa, para não tampar o rosto de quem está sentado.
        box(ctx, x + 0.72, y + 0.2, 0.42, 0.32, 11, 1, '#6b7280');
        box(ctx, x + 0.72, y + 0.17, 0.42, 0.05, 12, 6, desk.lit ? '#94a3b8' : '#4b5563');
        if (desk.lit) {
          const glow = iso(x + 0.93, y + 0.17, 15);
          ctx.fillStyle = 'rgba(120, 220, 255, 0.35)';
          ctx.fillRect(glow.x - 4, glow.y - 3, 8, 6);
        }
        if (desk.worktree) {
          const p = iso(x + DESK_W, y + DESK_D, 6);
          ctx.fillStyle = '#c4b5fd';
          ctx.font = '700 6px ui-monospace, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('⎇', p.x + 3, p.y + 2);
        }
      }
    });
  }
  // Máquina de café.
  objs.push({ key: 0.2 + 0.8 + 0.6 + 0.5, draw: ctx => {
    box(ctx, 0.2, 0.6, 0.8, 0.5, 0, 14, '#6b4b3a');
    box(ctx, 0.3, 0.65, 0.6, 0.4, 14, 10, '#2c2c34');
    const p = iso(0.9, 0.85, 20);
    ctx.fillStyle = Math.floor(t / 600) % 2 ? '#ef4444' : '#7f1d1d';
    ctx.fillRect(p.x, p.y, 1.5, 1.5);
  } });
  // Bebedouro.
  objs.push({ key: 13.0 + 0.6 + 0.3 + 0.6, draw: ctx => {
    box(ctx, 13.0, 0.3, 0.6, 0.6, 0, 16, '#d8dee9');
    box(ctx, 13.1, 0.4, 0.4, 0.4, 16, 10, '#7dd3fc');
  } });
  // Fliperama genérico na ala de games.
  objs.push({ key: 13.2 + 0.7 + 5.2 + 0.7, draw: ctx => {
    box(ctx, 13.2, 5.2, 0.7, 0.7, 0, 30, '#9333ea');
    const p = iso(13.2, 5.55, 24);
    ctx.fillStyle = ['#22d3ee', '#a3e635', '#f472b6'][Math.floor(t / 400) % 3];
    ctx.fillRect(p.x - 3, p.y - 3, 6, 5);
  } });
  // Rack de servidores na ala de software.
  objs.push({ key: 0.2 + 0.7 + 9.2 + 0.6, draw: ctx => {
    box(ctx, 0.2, 9.2, 0.7, 0.6, 0, 30, '#334155');
    for (let i = 0; i < 4; i++) {
      const p = iso(0.9, 9.5, 6 + i * 6);
      ctx.fillStyle = (Math.floor(t / 300) + i) % 3 ? '#22c55e' : '#14532d';
      ctx.fillRect(p.x + 1, p.y, 1.5, 1);
    }
  } });
  // Plantas nos cantos.
  for (const [px, py] of [[13.3, 9.3], [6.9, 9.4], [0.3, 4.9]]) {
    objs.push({ key: px + py + 0.8, draw: ctx => {
      box(ctx, px, py, 0.4, 0.4, 0, 6, '#b45309');
      const p = iso(px + 0.2, py + 0.2, 14);
      ctx.fillStyle = '#16a34a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(p.x - 1.5, p.y - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    } });
  }
  return objs;
}

/* ---------- Personagens ---------- */

type Desk = { x: number; y: number; kind: 'software' | 'games' | 'chat'; worktree: boolean; lit: boolean };

interface Actor {
  key: string;
  label: string;
  look: Look;
  status: NodeStatus;
  session: SessionSummary;
  node: TreeNode | null;
  seat: Pt;
  deskFront: Pt;
  parentKey: string | null;
  pos: Pt;
  target: Pt | null;
  mode: 'desk' | 'walk' | 'visit';
  until: number;
  icon: string;
  facing: 1 | -1;
  bbox?: { x: number; y: number; w: number; h: number };
}

interface Placement {
  key: string;
  label: string;
  look: Look;
  status: NodeStatus;
  session: SessionSummary;
  node: TreeNode | null;
  desk: Desk;
  parentKey: string | null;
}

/** Distribui chats, skills e subagentes nas mesas de cada ala. */
function place(sessions: SessionSummary[]): { placements: Placement[]; hidden: number } {
  const free = { software: [...SLOTS.software], games: [...SLOTS.games], chat: [...SLOTS.chat] };
  const placements: Placement[] = [];
  let hidden = 0;
  for (const session of sessions) {
    const chatSlot = free.chat.shift();
    if (!chatSlot) {
      hidden += 1 + session.tree.reduce((n, r) => n + 1 + r.children.length, 0);
      continue;
    }
    const chatKey = `${session.sessionId}:chat`;
    placements.push({
      key: chatKey, label: sessionLabel(session), look: lookFor(session.sessionId, '', 'chat'),
      status: session.active ? 'trabalhando' : 'concluido', session, node: null,
      desk: { x: chatSlot[0], y: chatSlot[1], kind: 'chat', worktree: false, lit: session.active }, parentKey: null
    });
    // Prioriza o que está rodando e o mais recente.
    const roots = [...session.tree].reverse().slice(0, 4);
    for (const root of roots) {
      const wing = root.pack === 'games' ? 'games' : 'software';
      const slot = free[wing].shift();
      if (!slot) { hidden += 1 + root.children.length; continue; }
      const rootKey = `${session.sessionId}:${root.id}`;
      placements.push({
        key: rootKey, label: shortName(root.name), look: lookFor(root.name, root.pack, 'skill'), status: root.status,
        session, node: root, desk: { x: slot[0], y: slot[1], kind: wing, worktree: false, lit: root.status === 'trabalhando' }, parentKey: chatKey
      });
      const kids = [...root.children].sort((a, b) => Number(b.status !== 'concluido') - Number(a.status !== 'concluido')).slice(0, 6);
      hidden += root.children.length - kids.length;
      for (const kid of kids) {
        const kidWing = kid.pack === 'games' ? 'games' : 'software';
        const kidSlot = free[kidWing].shift();
        if (!kidSlot) { hidden++; continue; }
        placements.push({
          key: `${session.sessionId}:${kid.id}`, label: shortName(kid.name), look: lookFor(kid.name + kid.id, kid.pack, 'sub'),
          status: kid.status, session, node: kid,
          desk: { x: kidSlot[0], y: kidSlot[1], kind: kidWing, worktree: Boolean(kid.worktree), lit: kid.status === 'trabalhando' },
          parentKey: rootKey
        });
      }
    }
  }
  return { placements, hidden };
}

// Atrás da mesa e centralizado na tela: recua igual em x e y.
const seatOf = (d: Desk): Pt => ({ x: d.x + DESK_W / 2 - 0.4, y: d.y + DESK_D / 2 - 0.55 });
const frontOf = (d: Desk): Pt => ({ x: d.x + DESK_W / 2, y: d.y + DESK_D + 0.45 });
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function nextMove(actor: Actor, actors: Map<string, Actor>, now: number) {
  if (actor.status !== 'trabalhando') {
    actor.target = actor.seat;
    actor.mode = 'walk';
    return;
  }
  if (actor.mode === 'visit' || (actor.mode === 'walk' && !actor.target)) {
    actor.target = actor.seat;
    actor.mode = 'walk';
    actor.icon = '';
    return;
  }
  // Na mesa: fica digitando um tempo e às vezes sai para uma volta.
  if (Math.random() < 0.55) {
    actor.mode = 'desk';
    actor.until = now + rand(3000, 7000);
    return;
  }
  const working = [...actors.values()].filter(a => a.parentKey === actor.key && a.status === 'trabalhando');
  const parent = actor.parentKey ? actors.get(actor.parentKey) : undefined;
  if (working.length && Math.random() < 0.6) {
    // Quem delega vai até a mesa de quem está trabalhando.
    const other = working[Math.floor(Math.random() * working.length)];
    actor.target = other.deskFront;
    actor.icon = '💬';
  } else if (parent && Math.random() < 0.4) {
    actor.target = parent.deskFront;
    actor.icon = '📋';
  } else {
    const poi = POIS[Math.floor(Math.random() * POIS.length)];
    actor.target = poi.at;
    actor.icon = poi.icon;
  }
  actor.mode = 'walk';
}

function step(actor: Actor, actors: Map<string, Actor>, now: number, dt: number) {
  if (actor.mode === 'walk' && actor.target) {
    const dx = actor.target.x - actor.pos.x;
    const dy = actor.target.y - actor.pos.y;
    const dist = Math.hypot(dx, dy);
    const speed = 1.7 * dt;
    if (dist <= speed) {
      actor.pos = { ...actor.target };
      const atSeat = actor.target === actor.seat;
      actor.target = null;
      actor.mode = atSeat ? 'desk' : 'visit';
      actor.until = now + (atSeat ? rand(3000, 7000) : rand(1500, 3000));
      if (atSeat) actor.icon = '';
    } else {
      actor.pos = { x: actor.pos.x + (dx / dist) * speed, y: actor.pos.y + (dy / dist) * speed };
      // Na tela, x cresce com (x - y): é isso que decide o lado para onde olha.
      const screenDx = dx - dy;
      if (Math.abs(screenDx) > 0.01) actor.facing = screenDx > 0 ? 1 : -1;
    }
    return;
  }
  if (now >= actor.until) nextMove(actor, actors, now);
  else if (actor.status !== 'trabalhando' && actor.pos !== actor.seat && actor.mode !== 'walk') {
    actor.target = actor.seat;
    actor.mode = 'walk';
  }
}

function drawActor(ctx: CanvasRenderingContext2D, actor: Actor, t: number, selected: boolean) {
  const p = iso(actor.pos.x, actor.pos.y);
  const walking = actor.mode === 'walk';
  const typing = actor.mode === 'desk' && actor.status === 'trabalhando';
  const frame: Frame = walking ? (Math.floor(t / 140) % 2 ? 'walk1' : 'walk2') : typing ? (Math.floor(t / 220) % 2 ? 'type1' : 'type2') : 'idle';
  const img = sprite(actor.look, frame);
  const bob = !walking && !typing ? Math.floor(t / 900 + hash(actor.key)) % 2 : 0;
  const x = Math.round(p.x - 7);
  const y = Math.round(p.y - 19 + bob);

  // Sombra.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 0.5, 5.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (selected) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 0.5, 7.5, 3.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  if (actor.status === 'concluido') ctx.globalAlpha = 0.6;
  if (actor.facing === -1) {
    ctx.translate(x + img.width, y);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0);
  } else {
    ctx.drawImage(img, x, y);
  }
  ctx.restore();
  actor.bbox = { x, y, w: img.width, h: img.height };
}

function drawLabels(ctx: CanvasRenderingContext2D, actor: Actor, t: number, selected: boolean) {
  const p = iso(actor.pos.x, actor.pos.y);
  const top = p.y - 22;
  // Quem já terminou fica com o nome discreto, para não poluir a sala.
  if (actor.status === 'concluido' && !selected) {
    ctx.font = '500 4px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(228, 228, 231, 0.55)';
    ctx.fillText(actor.label.length > 16 ? actor.label.slice(0, 15) + '…' : actor.label, p.x, top + 1);
    return;
  }
  ctx.font = `${selected ? 700 : 600} 5px ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'center';
  const label = actor.label.length > 18 ? actor.label.slice(0, 17) + '…' : actor.label;
  const w = ctx.measureText(label).width + 4;
  ctx.fillStyle = selected ? 'rgba(253, 224, 71, 0.95)' : actor.look.variant === 'chat' ? 'rgba(249, 115, 22, 0.9)' : 'rgba(15, 15, 22, 0.78)';
  ctx.fillRect(p.x - w / 2, top - 5, w, 7);
  ctx.fillStyle = selected ? '#18181b' : '#f4f4f5';
  ctx.fillText(label, p.x, top);

  // Balão de status em cima do nome.
  let bubble = '';
  if (actor.icon && actor.mode !== 'desk') bubble = actor.icon;
  else if (actor.status === 'trabalhando' && actor.mode === 'desk') bubble = ['·  ', '·· ', '···'][Math.floor(t / 350) % 3];
  else if (actor.status === 'parado') bubble = '…';
  if (!bubble) return;
  const by = top - 13;
  ctx.font = '700 6px ui-monospace, Menlo, monospace';
  const bw = Math.max(10, ctx.measureText(bubble).width + 5);
  ctx.fillStyle = actor.status === 'parado' ? '#fbbf24' : actor.status === 'concluido' ? '#86efac' : '#f8fafc';
  ctx.fillRect(p.x - bw / 2, by - 5, bw, 8);
  ctx.beginPath();
  ctx.moveTo(p.x - 1.5, by + 3);
  ctx.lineTo(p.x + 1.5, by + 3);
  ctx.lineTo(p.x, by + 5);
  ctx.fill();
  ctx.fillStyle = '#18181b';
  ctx.fillText(bubble, p.x, by + 1.5);
}

/* ---------- Componente ---------- */

export function Room({ sessions, home, title }: { sessions: SessionSummary[]; home?: string; title?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const actorsRef = useRef(new Map<string, Actor>());
  const desksRef = useRef<Desk[]>([]);
  const selectedRef = useRef<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [scale, setScale] = useState(2);
  const { placements, hidden } = useMemo(() => place(sessions), [sessions]);

  // Sincroniza personagens com os dados novos sem teletransportar quem já está na sala.
  useEffect(() => {
    const actors = actorsRef.current;
    const keep = new Set<string>();
    for (const p of placements) {
      keep.add(p.key);
      const seat = seatOf(p.desk);
      const existing = actors.get(p.key);
      if (existing) {
        Object.assign(existing, { label: p.label, look: p.look, status: p.status, session: p.session, node: p.node, parentKey: p.parentKey });
        if (existing.seat.x !== seat.x || existing.seat.y !== seat.y) {
          existing.seat = seat;
          existing.deskFront = frontOf(p.desk);
          existing.target = seat;
          existing.mode = 'walk';
        }
      } else {
        actors.set(p.key, {
          key: p.key, label: p.label, look: p.look, status: p.status, session: p.session, node: p.node, parentKey: p.parentKey,
          seat, deskFront: frontOf(p.desk), pos: { ...seat }, target: null, mode: 'desk',
          until: performance.now() + rand(500, 4000), icon: '', facing: 1
        });
      }
    }
    for (const key of [...actors.keys()]) if (!keep.has(key)) actors.delete(key);
    desksRef.current = placements.map(p => p.desk);
  }, [placements]);

  // Escala inteira para manter o pixel nítido.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const update = () => setScale(Math.max(1, Math.min(4, Math.floor(wrap.clientWidth / BASE_W))));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = BASE_W * scale * dpr;
    canvas.height = BASE_H * scale * dpr;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#0d0d12';
      ctx.fillRect(0, 0, BASE_W, BASE_H);
      drawRoom(ctx, now);
      const actors = actorsRef.current;
      actors.forEach(a => step(a, actors, now, dt));
      const objs: Obj[] = [
        ...furniture(now, desksRef.current),
        ...[...actors.values()].map(a => ({ key: a.pos.x + a.pos.y, draw: (c: CanvasRenderingContext2D) => drawActor(c, a, now, a.key === selectedRef.current) }))
      ];
      objs.sort((a, b) => a.key - b.key).forEach(o => o.draw(ctx));
      [...actors.values()].sort((a, b) => a.pos.x + a.pos.y - (b.pos.x + b.pos.y))
        .forEach(a => drawLabels(ctx, a, now, a.key === selectedRef.current));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scale]);

  const pick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * BASE_W;
    const y = ((e.clientY - rect.top) / rect.height) * BASE_H;
    const hit = [...actorsRef.current.values()]
      .filter(a => a.bbox && x >= a.bbox.x - 2 && x <= a.bbox.x + a.bbox.w + 2 && y >= a.bbox.y - 10 && y <= a.bbox.y + a.bbox.h)
      .sort((a, b) => b.pos.x + b.pos.y - (a.pos.x + a.pos.y))[0];
    setSelected(hit ? hit.key : null);
  };

  const chosen = placements.find(p => p.key === selected);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div ref={wrapRef} className="relative min-w-0 overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0d12]">
        <canvas ref={canvasRef} onClick={pick} className="mx-auto block cursor-pointer [image-rendering:pixelated]"
          style={{ width: BASE_W * scale, height: BASE_H * scale }} />
        {title && <p className="absolute left-3 top-2 rounded bg-zinc-900/80 px-2 py-0.5 text-xs text-zinc-300">📁 {title}</p>}
        {!placements.length && (
          <p className="absolute inset-x-0 top-4 text-center text-sm text-zinc-400">Sala vazia: ninguém do agentwsmmga trabalhando nesse período.</p>
        )}
        {hidden > 0 && <p className="absolute bottom-2 right-3 text-xs text-zinc-500">+{hidden} fora da sala (veja a visão profissional)</p>}
      </div>
      <Card className="space-y-3 text-sm">
        {chosen ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{chosen.node ? shortName(chosen.node.name) : `💬 ${chosen.label}`}</span>
              <StatusBadge status={chosen.status} />
              {chosen.node && <PackBadge pack={chosen.node.pack} empty="—" />}
            </div>
            <p className="text-xs text-zinc-500">
              {chosen.node ? (chosen.node.kind === 'subagent' ? 'subagente' : chosen.node.kind) : 'chat'} · {sessionLabel(chosen.session, home)} · {shortPath(chosen.session.project, home)}
            </p>
            {chosen.node ? <NodeDetails node={chosen.node} home={home} /> : (
              <div className="space-y-1">
                {chosen.session.lastAction && <p className="text-zinc-400">Última ação: <span className="font-mono text-zinc-200">{chosen.session.lastAction}</span></p>}
                <p className="text-zinc-400">{chosen.session.tree.length} skill(s) chamadas nesta conversa.</p>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="font-medium">Como ler a sala</p>
            <ul className="space-y-1 text-zinc-400">
              <li><span className="text-orange-400">■</span> fone laranja: o chat (a conversa)</li>
              <li><span className="text-sky-400">■</span>/<span className="text-fuchsia-400">■</span> camisa azul ou roxa: skill de software ou games</li>
              <li>boné: subagente chamado pela skill</li>
              <li><span className="text-violet-300">⎇</span> mesa roxa: subagente numa worktree própria</li>
              <li>··· digitando · 💬 conversando · … parado · apagado: concluído</li>
            </ul>
            <p className="text-xs text-zinc-500">Clique num personagem para ver o que ele está fazendo.</p>
          </>
        )}
      </Card>
    </div>
  );
}
