import { memoryFingerprint } from '../memory/store';
import { redact, safeExcerpt } from './redact';

/**
 * Extractors locais por regras, sem LLM: alta precisão e pouca cobertura, de propósito.
 * Só olham pedidos do usuário com uma intenção explícita de registrar algo.
 */

export interface Extracted {
  type: 'decision' | 'business-rule' | 'preference' | 'game-design';
  title: string;
  body: string;
  reason: string;
  fingerprint: string;
  redactions: number;
}

const TRIGGERS: { reason: string; re: RegExp }[] = [
  {
    reason: 'pedido explícito para registrar',
    re: /\b(?:lembr[ae]\s+(?:disso|de\s+que|que)|registr[ae]\s+(?:isso|como|que)|anot[ae]\s+(?:isso|que|a[ií])|guard[ae]\s+(?:isso|que)|salv[ae]\s+(?:isso|como)\s+(?:na\s+)?mem[oó]ria|remember\s+(?:this|that))\b\s*[:,-]?\s*/i
  },
  {
    reason: 'regra declarada',
    re: /\b(?:a\s+regra\s+(?:é|eh)|regra\s+de\s+neg[oó]cio\s*:|a\s+partir\s+de\s+agora|daqui\s+(?:pra|para)\s+frente|from\s+now\s+on)\b\s*[:,-]?\s*/i
  },
  {
    reason: 'decisão declarada',
    re: /\b(?:decidimos|ficou\s+decidido|a\s+decis[aã]o\s+(?:é|eh|foi)|vamos\s+(?:usar|adotar|seguir\s+com)|we\s+decided|let'?s\s+go\s+with)\b\s*[:,-]?\s*/i
  }
];

const TYPE_HINTS: { type: Extracted['type']; re: RegExp }[] = [
  { type: 'game-design', re: /\b(pilar|mec[aâ]nica|core\s+loop|gameplay|inimigo|chef[aã]o|fase|level|jogador)\b/i },
  { type: 'business-rule', re: /\b(regra\s+de\s+neg|cliente|pedido|pagamento|pre[cç]o|fatura|plano|usu[aá]rio\s+(?:pode|n[aã]o\s+pode|deve))\b/i },
  { type: 'preference', re: /\b(prefiro|eu\s+gosto|meu\s+estilo|fala\s+comigo|me\s+cham[ae])\b/i }
];

/** Prompts automáticos (comandos, notificações, lembretes do sistema) não são falas do usuário. */
function isMachineText(text: string) {
  return /^\s*</.test(text) || /<(?:command-name|task-notification|system-reminder)>/.test(text);
}

function sentences(text: string): string[] {
  return text
    .replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, ' ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function titleFrom(text: string): string {
  const clean = text.replace(/^[\s:,-]+/, '').replace(/[.!?\s]+$/, '');
  const short = clean.length > 80 ? clean.slice(0, 77).replace(/\s+\S*$/, '') + '…' : clean;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function extractFromPrompt(prompt: string, max = 3): Extracted[] {
  if (!prompt || isMachineText(prompt)) return [];
  const list = sentences(prompt);
  const found: Extracted[] = [];
  for (let i = 0; i < list.length && found.length < max; i++) {
    const sentence = list[i];
    for (const { reason, re } of TRIGGERS) {
      const match = re.exec(sentence);
      if (!match) continue;
      let content = sentence.slice(match.index + match[0].length).trim();
      // "lembra disso:" sozinho na frase → o conteúdo está na frase seguinte.
      if (content.length < 12 && list[i + 1]) content = `${content} ${list[++i]}`.trim();
      if (content.length < 12) break;
      // Redige antes de cortar: um pedaço de token cortado no meio escaparia do filtro.
      const body = safeExcerpt(sentence.length > content.length + 40 ? sentence : content, 400);
      const title = titleFrom(redact(content).text);
      const type = TYPE_HINTS.find(h => h.re.test(`${sentence} ${content}`))?.type ?? 'decision';
      found.push({ type, title, body: body.text, reason, fingerprint: memoryFingerprint(title, body.text), redactions: body.count });
      break;
    }
  }
  return found;
}
