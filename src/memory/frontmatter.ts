/**
 * Parser/serializador mínimo de frontmatter YAML, suficiente para os arquivos de memória:
 * valores escalares (com ou sem aspas duplas) e listas inline no formato [a, "b c"].
 * Evita adicionar uma dependência de YAML ao CLI.
 */

export type FrontmatterValue = string | string[];
export type Frontmatter = Record<string, FrontmatterValue>;

function unquote(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function splitList(inner: string): string[] {
  const items: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && inQuotes && i + 1 < inner.length) {
      current += ch + inner[++i];
    } else if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === ',' && !inQuotes) {
      items.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  items.push(current);
  return items.map(unquote).filter(item => item.length > 0);
}

export function parseFrontmatter(text: string): { data: Frontmatter; body: string } | null {
  const normalized = text.replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);
  if (!match) return null;

  const data: Frontmatter = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const sep = line.indexOf(':');
    if (sep <= 0) continue;
    const key = line.slice(0, sep).trim();
    const raw = line.slice(sep + 1).trim();
    data[key] = raw.startsWith('[') && raw.endsWith(']') ? splitList(raw.slice(1, -1)) : unquote(raw);
  }
  return { data, body: match[2].trim() };
}

function quote(value: string): string {
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ') + '"';
}

export function serializeFrontmatter(data: Frontmatter, body: string): string {
  const lines = Object.entries(data).map(([key, value]) =>
    Array.isArray(value) ? `${key}: [${value.map(quote).join(', ')}]` : `${key}: ${quote(value)}`
  );
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}
