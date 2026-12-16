---
id: "dec-20261216-skills-separadas-por-pack-no-nome-e05b"
type: "decision"
status: "proposed"
title: "Skills separadas por pack no nome"
tags: ["pack", "personas", "arquitetura"]
pack: ""
agents: []
source: "conversa 2026-12-16: separação dos agents por pack; src/packs.ts"
created: "2026-12-16"
updated: "2026-12-16"
supersedes: []
superseded_by: ""
---

Cada pack é um time completo e independente: agent-wsmmga-<pack>-<papel> (software, games). Os packs não compartilham personas; um pack novo (ex.: viagens) entra em src/packs.ts, src/personas/<pack>.ts e src/context/profiles.ts. Ids antigos (dev, gd) seguem aceitos no context.
