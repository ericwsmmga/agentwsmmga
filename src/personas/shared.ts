/** Uma persona gerada como skill (SKILL.md). */
export interface Persona {
  id: string;
  name: string;
  description: string;
  content: string;
}

/** Escapa um texto para uso seguro como string YAML entre aspas duplas. */
function yamlString(value: string): string {
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ') + '"';
}

export function renderSkill(agent: Persona): string {
  return `---\nname: ${agent.id}\ndescription: ${yamlString(agent.description)}\n---\n# ${agent.name}\n\n${agent.content}\n`;
}

export function transitionDirective(): string {
  return `\n\n**Diretiva de Transição:** Ao concluir o trabalho e passar a demanda para outra persona (por exemplo, de PO para Dev), recomende que o usuário inicie uma nova conversa com a próxima persona para manter o contexto organizado.`;
}

export function userContext(name: string, tone: string): string {
  return `**Contexto do Usuário:**\n- Nome: ${name}\n- Tom de voz: ${tone}`;
}

/**
 * Ensina cada persona a consultar e a registrar o contexto persistido do projeto,
 * sempre filtrado pelo pack dela, para não misturar decisões de domínios diferentes.
 */
export function memoryDirective(agentId: string, pack: string): string {
  return `

**Contexto Persistido do projeto (memórias do pack ${pack}):**
- Antes de começar, recupere só o contexto necessário, em vez de pedir o histórico das conversas anteriores:
  \`agentwsmmga context --agent ${agentId} --goal "<objetivo da tarefa>"\`
  Para uma visão geral barata, leia \`.agentwsmmga/INDEX.md\` (uma linha por memória). Para aprofundar, use \`agentwsmmga memory search <palavras> --pack ${pack}\` ou \`agentwsmmga memory get <id>\`.
- Decisões aprovadas prevalecem sobre propostas. Consulte rejeitadas ou substituídas (\`--include-inactive\`) só quando precisar entender por que um caminho foi descartado.
- Ao usar uma memória, cite o id dela. Se ela conflitar com o código ou com o pedido atual, aponte o conflito ao usuário.
- **Registre durante a conversa, não só no fim.** Sempre que o usuário fechar uma decisão estrutural (arquitetura, stack ou engine, critério do projeto, regra de negócio, padrão de código, pilar ou mecânica), registre na hora:
  \`agentwsmmga memory add --pack ${pack} --type <tipo> --title "<título curto>" --body "<decisão e motivo, em até 5 linhas>" --tags <temas> --source "conversa AAAA-MM-DD: <assunto>"\`
  Se a decisão substituir outra, use \`--supersedes <id>\`. Ela nasce como proposta; ao fim da tarefa, liste as propostas da sessão e pergunte quais aprovar (\`agentwsmmga memory status <id> approved\`). Nunca aprove sozinho e nunca grave segredos ou credenciais.
- As memórias ficam em \`.agentwsmmga/\` e são versionadas com o código: inclua esses arquivos no commit da tarefa.
- Se o comando \`agentwsmmga\` não estiver disponível, siga com a documentação do projeto.`;
}

/** Acrescenta a diretiva de memória do pack ao fim do conteúdo de cada persona. */
export function withMemory(agents: Persona[], pack: string): Persona[] {
  return agents.map(agent => ({ ...agent, content: agent.content + memoryDirective(agent.id.replace('agent-wsmmga-', ''), pack) }));
}
