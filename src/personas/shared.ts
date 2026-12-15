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

/** Ensina cada persona a consumir apenas o contexto persistido necessário para a sua responsabilidade. */
export function memoryDirective(shortId: string): string {
  return `

**Contexto Persistido (memórias):**
- Antes de começar, recupere só o contexto necessário para a tarefa, em vez de pedir o histórico das sessões anteriores:
  \`agentwsmmga context --agent ${shortId} --goal "<objetivo da tarefa>"\`
  Para focar em um tipo, adicione \`--type decision\`, \`business-rule\`, \`preference\` ou \`repo-knowledge\`. Para aprofundar, use \`agentwsmmga memory search <palavras>\` ou \`agentwsmmga memory get <id>\`.
- Decisões aprovadas prevalecem sobre propostas. Consulte rejeitadas ou substituídas (\`--include-inactive\`) apenas quando precisar entender por que um caminho foi descartado.
- Ao usar uma memória, cite o id dela. Se ela conflitar com o código ou com o pedido atual, aponte o conflito ao usuário.
- Para registrar uma decisão, regra ou preferência nova: \`agentwsmmga memory add --type <tipo> --title "<título>" --body "<conteúdo>" --source "<origem>"\`. Ela nasce como proposta; só marque como aprovada (\`agentwsmmga memory status <id> approved\`) depois que o usuário aprovar. Nunca grave segredos ou credenciais.
- Se o comando \`agentwsmmga\` não estiver disponível, siga com a documentação do projeto.`;
}

/** Acrescenta a diretiva de memória ao fim do conteúdo de cada persona. */
export function withMemory(agents: Persona[]): Persona[] {
  return agents.map(agent => ({ ...agent, content: agent.content + memoryDirective(agent.id.replace('agent-wsmmga-', '')) }));
}
