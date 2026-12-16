---
id: "dec-20261216-painel-local-em-react-servido-por-agentw-9e9a"
type: "decision"
status: "proposed"
title: "Painel local em React servido por agentwsmmga ui"
tags: ["painel", "frontend", "react", "seguranca"]
pack: ""
agents: []
source: "conversa 2026-12-16: painel; docs/painel.md"
created: "2026-12-16"
updated: "2026-12-16"
supersedes: []
superseded_by: ""
---

Front em web/ (Vite + React + Tailwind), build em dist/web servido por node:http sem dependências novas na CLI. Escuta só 127.0.0.1, recusa Host/Origin externos. Abas: atividade (logs do Claude Code), agentes instalados, memórias (aprovar/rejeitar) e gerar packs.
