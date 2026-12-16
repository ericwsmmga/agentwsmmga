---
id: "dec-20261215-tipos-de-memoria-game-design-e-tuning-51c2"
type: "decision"
status: "approved"
title: "Tipos de memória game-design e tuning"
tags: ["memoria", "game", "tuning", "arquitetura"]
pack: ""
agents: []
source: "Tarefa: pack de game development (branch feat/game-pack); src/memory/types.ts, src/context/profiles.ts"
created: "2026-12-15"
updated: "2026-12-16"
supersedes: []
superseded_by: ""
---

Tipos novos: game-design (pilares, fantasia do jogador, core loop, mecânicas aprovadas; prefixo gd) e tuning (números de balanceamento, curvas, custos; prefixo tun). tuning é volátil e não pode ser global, como repo-knowledge. tuning entra só nos perfis systems e playtest; dev e qa recebem game-design, mas não tuning, para economizar contexto.
