import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Player } from './schema';
import { similarPlayers } from './similar';

const all: Player[] = readdirSync('src/data/players').filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`src/data/players/${f}`, 'utf8')));
const get = (slug: string) => all.find((p) => p.slug === slug)!;

describe('gợi ý cầu thủ để so sánh', () => {
  it('không gợi ý chính mình, đủ số lượng', () => {
    const s = similarPlayers(get('lionel-messi'), all, 8);
    expect(s).toHaveLength(8);
    expect(s.map((p) => p.slug)).not.toContain('lionel-messi');
  });
  it('tiền đạo cùng thời được ưu tiên hơn hậu vệ', () => {
    const lines = similarPlayers(get('erling-haaland'), all, 8).map((p) => p.position);
    expect(lines.filter((x) => ['FW', 'ST', 'W'].includes(x)).length).toBeGreaterThanOrEqual(6);
  });
});
