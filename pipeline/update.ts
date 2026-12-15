/**
 * Cập nhật dữ liệu hằng ngày.
 *
 *   npm run data:update                         # từ ngày sau coveredUntil tới hôm qua (UTC)
 *   npm run data:update -- --since 2026-12-01 --until 2026-12-07
 *   npm run data:update -- --provider api-football
 *   npm run data:update -- --approve demo:leo-varela:2026-12-06   # duyệt trận đang bị giữ
 *   npm run data:update -- --dry-run            # chỉ in kết quả, không ghi file
 *
 * Nhà cung cấp mặc định lấy từ biến môi trường DATA_PROVIDER (mặc định "demo").
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { dataMeta, match as matchSchema, matchLog, player as playerSchema, type Match, type Player } from '../src/lib/schema';
import { addDays, toISODate } from './dates';
import { findAnomalies } from './anomalies';
import { mergeMatches } from './merge';
import { PROVIDERS } from './providers';

const DATA = 'src/data';
const PLAYERS_DIR = join(DATA, 'players');
const MATCHES_DIR = join(DATA, 'matches');
const META_FILE = join(DATA, 'meta.json');
const OVERRIDES_FILE = join(DATA, 'overrides.json');
const PENDING_FILE = 'pipeline/review/pending.json';

interface Pending { player: string; match: Match; reasons: string[]; heldAt: string }
interface Correction { matchId: string; set: Partial<Match>; reason: string }

const readJson = <T>(file: string, fallback: T): T => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const writeJson = (file: string, data: unknown) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');

const { values: args } = parseArgs({
  options: {
    provider: { type: 'string', default: process.env.DATA_PROVIDER || 'demo' },
    since: { type: 'string' },
    until: { type: 'string' },
    approve: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

async function main() {
  const now = new Date();
  const today = toISODate(now);
  const provider = PROVIDERS[args.provider!];
  if (!provider) throw new Error(`Không có nhà cung cấp "${args.provider}". Có: ${Object.keys(PROVIDERS).join(', ')}`);

  const meta = dataMeta.parse(readJson(META_FILE, null));
  const since = args.since ?? addDays(meta.coveredUntil, 1);
  const until = args.until ?? addDays(today, -1); // chỉ lấy trận đã xong: tới hết hôm qua
  const players: Player[] = readdirSync(PLAYERS_DIR).filter((f) => f.endsWith('.json'))
    .map((f) => playerSchema.parse(readJson(join(PLAYERS_DIR, f), null)));
  const corrections = readJson<{ corrections: Correction[] }>(OVERRIDES_FILE, { corrections: [] }).corrections;
  const pending = readJson<{ matches: Pending[] }>(PENDING_FILE, { matches: [] }).matches;
  const approveIds = new Set((args.approve ?? '').split(',').map((s) => s.trim()).filter(Boolean));

  // 1. Lấy trận từ nhà cung cấp
  const warnings: string[] = [];
  const fetched = since <= until
    ? await provider.fetchMatches({ players, since, until, warn: (w) => warnings.push(w) })
    : new Map<string, unknown[]>();
  console.log(`Nguồn: ${provider.name} · khoảng: ${since} → ${until}${since > until ? ' (không có ngày mới)' : ''}`);

  const incoming = new Map<string, Match[]>();
  const held: Pending[] = pending.filter((p) => !approveIds.has(p.match.id));
  const errors: string[] = [];

  // Trận được duyệt từ hàng chờ: áp dụng thẳng, bỏ qua kiểm tra bất thường
  for (const p of pending.filter((p) => approveIds.has(p.match.id))) {
    incoming.set(p.player, [...(incoming.get(p.player) ?? []), p.match]);
  }
  for (const id of approveIds) if (!pending.some((p) => p.match.id === id)) errors.push(`--approve: không có trận ${id} trong hàng chờ`);

  for (const p of players) {
    for (const raw of fetched.get(p.slug) ?? []) {
      // 2. Sửa tay (overrides) trước khi kiểm tra
      const id = (raw as { id?: string }).id;
      const fix = corrections.find((c) => c.matchId === id);
      const parsed = matchSchema.safeParse(fix ? { ...(raw as object), ...fix.set } : raw);
      if (!parsed.success) {
        errors.push(`${p.slug} ${id ?? '?'}: dữ liệu không hợp lệ — ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
        continue;
      }
      // 3. Kiểm tra bất thường → giữ lại chờ duyệt
      const reasons = findAnomalies(p, parsed.data, today);
      if (reasons.length && !held.some((h) => h.match.id === parsed.data.id)) {
        held.push({ player: p.slug, match: parsed.data, reasons, heldAt: now.toISOString() });
        continue;
      }
      if (reasons.length) continue;
      incoming.set(p.slug, [...(incoming.get(p.slug) ?? []), parsed.data]);
    }
  }

  // 4. Cộng dồn vào dữ liệu
  const summary: string[] = [];
  let changedPlayers = 0;
  for (const p of players) {
    const matches = incoming.get(p.slug);
    if (!matches?.length) continue;
    const logFile = join(MATCHES_DIR, `${p.slug}.json`);
    const log = matchLog.parse(readJson(logFile, { player: p.slug, matches: [] })).matches;
    const result = mergeMatches(p, log, matches);
    if (!result.added.length && !result.updated.length) continue;
    changedPlayers++;
    const next = playerSchema.parse({ ...result.player, dataSource: { ...p.dataSource, updatedAt: today } });
    const goals = result.added.reduce((s, m) => s + m.goals, 0);
    summary.push(`${p.name}: +${result.added.length} trận (${goals} bàn), sửa ${result.updated.length}`);
    if (!args['dry-run']) {
      writeJson(join(PLAYERS_DIR, `${p.slug}.json`), next);
      writeJson(logFile, { player: p.slug, matches: result.log });
    }
  }

  // 5. Ghi trạng thái
  if (!args['dry-run']) {
    const coveredUntil = since <= until && until > meta.coveredUntil ? until : meta.coveredUntil;
    writeJson(META_FILE, { lastUpdated: now.toISOString().replace(/\.\d+Z$/, 'Z'), provider: provider.name, coveredUntil });
    writeJson(PENDING_FILE, { matches: held });
  }

  // 6. Báo cáo (GitHub Actions hiện cảnh báo + bản tóm tắt)
  const newlyHeld = held.filter((h) => !pending.some((p) => p.match.id === h.match.id));
  console.log(`Cầu thủ thay đổi: ${changedPlayers}`);
  summary.forEach((s) => console.log('  ' + s));
  console.log(`Đang chờ duyệt: ${held.length} (mới: ${newlyHeld.length})`);
  const gh = !!process.env.GITHUB_ACTIONS;
  for (const h of newlyHeld) console.log(`${gh ? '::warning::' : '  ⚠ '}Giữ lại ${h.match.id}: ${h.reasons.join('; ')}`);
  for (const w of warnings) console.log(`${gh ? '::warning::' : '  ⚠ '}${w}`);
  for (const e of errors) console.log(`${gh ? '::error::' : '  ✗ '}${e}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      `### Cập nhật dữ liệu ${today}`,
      `Nguồn **${provider.name}**, ${since} → ${until}. Cầu thủ thay đổi: **${changedPlayers}**.`,
      ...summary.map((s) => `- ${s}`),
      warnings.length ? `\n**Lưu ý:**\n${warnings.map((w) => `- ${w}`).join('\n')}` : '',
      held.length ? `\n**${held.length} trận đang chờ duyệt** — xem \`${PENDING_FILE}\`, duyệt bằng \`npm run data:update -- --approve <id>\`.` : '',
      errors.length ? `\n**Lỗi:**\n${errors.map((e) => `- ${e}`).join('\n')}` : '',
    ].join('\n') + '\n');
  }
  // Dữ liệu sai từ nguồn → báo lỗi (job đỏ) nhưng vẫn giữ các phần hợp lệ đã ghi.
  if (errors.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
