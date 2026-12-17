---
id: "dec-20261217-update-pela-cli-skill-de-mantenedor-loca-5f86"
type: "decision"
status: "approved"
title: "Update pela CLI + skill de mantenedor local"
tags: ["update", "cli", "skills", "manutencao"]
pack: "software"
agents: []
source: "conversa 2026-12-17: agente para testar e atualizar; docs/proposta-update.md"
created: "2026-12-17"
updated: "2026-12-17"
supersedes: []
superseded_by: ""
---

agentwsmmga update (para todo usuário) atualiza pelo tarball só com confirmação (--yes pula), faz backup e gera as skills de novo reaproveitando nome e tom de cada pack já instalado. A skill de mantenedor fica versionada em .claude/skills deste repo, testa o build local e chama o update. Motivo: gerar as skills de novo à mão trocou o nome das skills de games.
