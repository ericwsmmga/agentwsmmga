---
id: "dec-20261215-pack-game-com-personas-gd-systems-e-play-cc9e"
type: "decision"
status: "approved"
title: "Pack game com personas gd, systems e playtest"
tags: ["game", "pack", "persona", "arquitetura"]
pack: ""
agents: []
source: "Tarefa: pack de game development (branch feat/game-pack); docs/game-pack.md"
created: "2026-12-15"
updated: "2026-12-16"
supersedes: []
superseded_by: ""
---

Novo pack game (--pack game) ao lado do pack software (padrão). Gera agent-wsmmga-gd, agent-wsmmga-systems e agent-wsmmga-playtest e reaproveita dev, review, qa e commit sem duplicar. No pack game, o Dev implementa a partir do contrato de feature do GD. Com claude-code + game, gera os subagentes wsmmga-game-researcher, wsmmga-design-critic e wsmmga-playtest-critic em .claude/agents/. Personas em src/personas/.
