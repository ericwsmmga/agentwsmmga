---
id: "dec-20261223-portao-de-seguranca-dentro-da-trinity-co-4051"
type: "decision"
status: "proposed"
title: "Portão de segurança dentro da Trinity, com referências sob demanda"
tags: ["seguranca", "personas", "subagentes"]
pack: "software"
agents: []
source: "conversa 2026-12-23: portão de segurança; docs/proposta-seguranca.md"
created: "2026-12-23"
updated: "2026-12-23"
supersedes: []
superseded_by: ""
---

A software-security absorve o portão (12 verificações e veredito SUBIR/RESSALVAS/NÃO SUBIR) em vez de criar outra persona. Conhecimento longo vai em references/, com marcador na primeira linha: só arquivo marcado é sobrescrito ou apagado. Todo achado alto ou crítico passa pelo security-verifier. No games, integridade fica com o QA e o integrity-auditor, sem persona de segurança.
