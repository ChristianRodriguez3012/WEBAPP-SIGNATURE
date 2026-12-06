type Token = { text: string; normalized: string };
export type ReferenceMatch = {
  line: number;
  referenceLine: number;
  reference: string;
  score: number;
  differences: { heard: string | null; reference: string | null }[];
};

const aliases: Record<string, string> = { q: "que", xq: "porque", pa: "para", pal: "parael" };

function tokenize(text: string): Token[] {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).map(word => {
    const plain = word.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    return { text: word, normalized: aliases[plain] ?? plain };
  });
}

function align(heard: Token[], reference: Token[]) {
  const costs = Array.from({ length: heard.length + 1 }, () => new Uint16Array(reference.length + 1));
  for (let row = 0; row <= heard.length; row++) costs[row][0] = row;
  for (let col = 0; col <= reference.length; col++) costs[0][col] = col;
  for (let row = 1; row <= heard.length; row++) {
    for (let col = 1; col <= reference.length; col++) {
      const same = heard[row - 1].normalized === reference[col - 1].normalized;
      costs[row][col] = Math.min(costs[row - 1][col] + 1, costs[row][col - 1] + 1,
        costs[row - 1][col - 1] + Number(!same));
    }
  }
  return costs;
}

export function compareReference(lines: string[], reference: string): ReferenceMatch[] {
  const candidates = reference.split(/\r?\n/).map((text, index) => ({
    text, index, tokens: tokenize(text),
  })).filter(item => item.tokens.length > 0);
  return lines.flatMap((text, line) => {
    const tokens = tokenize(text);
    if (!tokens.length) return [];
    let best: { candidate: typeof candidates[number]; score: number; costs: Uint16Array[] } | undefined;
    for (const candidate of candidates) {
      const total = Math.max(tokens.length, candidate.tokens.length);
      if (Math.min(tokens.length, candidate.tokens.length) / total < 0.5) continue;
      const costs = align(tokens, candidate.tokens);
      const score = 1 - costs[tokens.length][candidate.tokens.length] / total;
      if (score >= 0.5 && (!best || score > best.score ||
        (score === best.score && Math.abs(candidate.index - line) < Math.abs(best.candidate.index - line)))) {
        best = { candidate, score, costs };
      }
    }
    if (!best) return [];
    const { candidate, score, costs } = best;
    const differences: ReferenceMatch["differences"] = [];
    let row = tokens.length;
    let col = candidate.tokens.length;
    while (row || col) {
      const heard = tokens[row - 1];
      const expected = candidate.tokens[col - 1];
      const same = heard?.normalized === expected?.normalized;
      if (row && col && costs[row][col] === costs[row - 1][col - 1] + Number(!same)) {
        if (heard.text !== expected.text) differences.push({ heard: heard.text, reference: expected.text });
        row--;
        col--;
      } else if (row && costs[row][col] === costs[row - 1][col] + 1) {
        differences.push({ heard: heard.text, reference: null });
        row--;
      } else {
        differences.push({ heard: null, reference: expected.text });
        col--;
      }
    }
    return [{ line, referenceLine: candidate.index, reference: candidate.text, score, differences: differences.reverse() }];
  });
}
