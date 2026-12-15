/**
 * Công cụ dòng lệnh cho API-Football: tra mã, thêm cầu thủ, nạp số liệu các mùa cũ.
 *
 *   npm run api-football -- status                                  # gói, quota hôm nay (không tốn quota)
 *   npm run api-football -- teams "Manchester City"                 # tìm mã đội (CLB hoặc đội tuyển)
 *   npm run api-football -- leagues "Premier League"                # tìm mã giải
 *   npm run api-football -- player Haaland --team 50 --season 2024  # tìm mã cầu thủ trong một đội
 *   npm run api-football -- add 1100 --seasons 2022-2024 --national 1090
 *                                                                   # tạo src/data/players/<slug>.json
 *   npm run api-football -- backfill erling-haaland --seasons 2022-2024
 *                                                                   # nạp lại các mùa cho cầu thủ đã có
 *
 * Khai thác vào CSDL (chạy tiếp được: việc đã xong không gọi lại):
 *   npm run api-football -- enrich [--only lionel-messi,erling-haaland] [--seasons 2022-2024]
 *        ghép kiến tạo / số phút / đá chính / bàn phạt đền vào cầu thủ đã có (giữ trận + bàn của Wikipedia)
 *   npm run api-football -- harvest [--leagues 39,140] [--seasons 2024]
 *        danh mục: đội của từng giải, rồi cầu thủ của từng đội (kèm số liệu mùa)
 *   npm run api-football -- catalog Bellingham                      # tra danh mục trong CSDL (không tốn quota)
 *
 * Mỗi mùa của add/backfill tốn 1 request. Gói Free: 100 request/ngày, chỉ mùa 2022–2024.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { player as playerSchema, POSITIONS, type Player, type SeasonRow } from '../src/lib/schema';
import { toISODate } from './dates';
import { ApiFootballClient } from './providers/api-football/client';
import { countryCode } from './providers/api-football/mapping';
import { buildRows, DEFAULT_LEAGUES, enrichPlayer, harvest, rowKey } from './providers/api-football/catalog';
import { openDb } from '../db/client';
import { migrate } from '../db/migrate';
import { loadPlayers } from '../db/repo';
import { catalogCounts, searchCatalog } from '../db/catalog';
import { AccountError, QuotaError } from './providers/api-football/client';
import { parseSeasonList } from './providers/api-football/provider';

const PLAYERS_DIR = 'src/data/players';
const MATCHES_DIR = 'src/data/matches';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    team: { type: 'string' },
    league: { type: 'string' },
    season: { type: 'string' },
    seasons: { type: 'string' },
    national: { type: 'string' },
    slug: { type: 'string' },
    position: { type: 'string' },
    leagues: { type: 'string' },
    only: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});

const [cmd, arg] = positionals;
let client: ApiFootballClient;

const table = (rows: Record<string, unknown>[]) => (rows.length ? console.table(rows) : console.log('Không tìm thấy.'));

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "Attacker"/"Midfielder"/... của API → vị trí của site (chỉ là gợi ý, nên sửa tay). */
const POSITION_GUESS: Record<string, (typeof POSITIONS)[number]> = { Goalkeeper: 'GK', Defender: 'CB', Midfielder: 'CM', Attacker: 'ST' };

async function seasonStats(playerId: number, seasons: number[]) {
  const out: { profile: any; stats: any[] }[] = [];
  for (const season of seasons) {
    // Mùa đã qua không đổi nữa → lưu đĩa. Mùa hiện tại thì không.
    const done = season < new Date().getUTCFullYear() - 1;
    const res = await client.get('/players', { id: playerId, season }, { cache: done });
    if (res[0]) out.push({ profile: res[0].player, stats: res[0].statistics ?? [] });
    else console.log(`  (mùa ${season}: không có dữ liệu)`);
  }
  return out;
}

/**
 * Năm thật của các trận đội tuyển, theo (giải, mùa API): 1 request /fixtures mỗi mùa.
 * Giải có trận đã đá trải qua nhiều năm dương lịch → null (số tổng mùa không tách theo năm được).
 */
async function nationalYears(teamId: number, seasons: number[]) {
  const years = new Map<string, Set<number>>();
  for (const season of seasons) {
    const done = season < new Date().getUTCFullYear() - 1;
    const fixtures = await client.get('/fixtures', { team: teamId, season }, { cache: done });
    for (const f of fixtures) {
      if (!['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short)) continue;
      const key = `${f.league.id}|${season}`;
      if (!years.has(key)) years.set(key, new Set());
      years.get(key)!.add(new Date(f.fixture.date).getUTCFullYear());
    }
  }
  const skipped: string[] = [];
  const resolve = (leagueId: number, apiSeason: number) => {
    const set = years.get(`${leagueId}|${apiSeason}`);
    if (set?.size === 1) return [...set][0];
    skipped.push(`giải ${leagueId} mùa ${apiSeason} (${set ? [...set].sort().join(', ') : 'không thấy trận'})`);
    return null;
  };
  return { resolve, skipped };
}

const bySeason = (a: SeasonRow, b: SeasonRow) => a.season.slice(0, 4).localeCompare(b.season.slice(0, 4)) || a.teamType.localeCompare(b.teamType);

function save(p: Player) {
  const valid = playerSchema.parse(p);
  if (opt['dry-run']) return console.log(JSON.stringify(valid, null, 2));
  writeFileSync(join(PLAYERS_DIR, `${valid.slug}.json`), JSON.stringify(valid, null, 2) + '\n');
  const log = join(MATCHES_DIR, `${valid.slug}.json`);
  if (!existsSync(log)) writeFileSync(log, JSON.stringify({ player: valid.slug, matches: [] }, null, 2) + '\n');
  console.log(`Đã ghi src/data/players/${valid.slug}.json (${valid.seasons.length} dòng mùa).`);
}

function needSeasons(): number[] {
  const set = parseSeasonList(opt.seasons ?? opt.season);
  if (!set) throw new Error('Thiếu --seasons, vd --seasons 2022-2024');
  return [...set].sort();
}

async function main() {
  if (!cmd || cmd === 'help') return console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  if (cmd === 'catalog') {
    const db = await openDb();
    try {
      await migrate(db);
      console.log(await catalogCounts(db));
      if (arg) table(await searchCatalog(db, arg));
    } finally { await db.close(); }
    return;
  }
  client = ApiFootballClient.fromEnv();
  switch (cmd) {
    case 'harvest': {
      const db = await openDb();
      try {
        await migrate(db);
        const leagues = opt.leagues ? opt.leagues.split(',').map(Number).filter(Boolean) : DEFAULT_LEAGUES;
        const seasons = opt.seasons || opt.season ? needSeasons() : [2024];
        const rep = await harvest(db, client, { leagues, seasons, log: (m) => console.log(m) });
        console.log(`Việc: ${rep.done} làm mới, ${rep.skipped} đã xong trước đó, tổng đã biết ${rep.total} (danh sách đội của giải chưa lấy thì chưa tính).`);
        if (rep.stoppedBy) console.log(`⏸ Dừng: ${rep.stoppedBy} — chạy lại hôm sau để làm tiếp.`);
        console.log(await catalogCounts(db));
      } finally { await db.close(); }
      return;
    }
    case 'enrich': {
      const db = await openDb();
      try {
        await migrate(db);
        const seasons = opt.seasons || opt.season ? needSeasons() : [2022, 2023, 2024];
        const only = opt.only?.split(',').map((x) => x.trim()).filter(Boolean);
        // Cặp nổi bật trước, rồi theo slug
        const featured: string[] = JSON.parse(readFileSync('src/data/featured.json', 'utf8')).pairs.flat();
        const rank = (s: string) => (featured.includes(s) ? featured.indexOf(s) : 1e6);
        const players = (await loadPlayers(db)).filter((p) => !only || only.includes(p.slug)).sort((a, b) => rank(a.slug) - rank(b.slug) || a.slug.localeCompare(b.slug));
        const sum = { ok: 0, notFound: [] as string[], noData: [] as string[], skipped: 0 };
        for (const p of players) {
          try {
            const r = await enrichPlayer(db, client, p, seasons);
            if (r.status === 'skipped') { sum.skipped++; continue; }
            if (r.status === 'not-found') { sum.notFound.push(p.slug); console.log(`  ? ${p.slug}: không tìm được mã API (thêm tay externalIds.apiFootball)`); continue; }
            if (r.status === 'no-data') { sum.noData.push(p.slug); console.log(`  - ${p.slug} (#${r.apiId}): API không có số liệu CLB các mùa này`); continue; }
            sum.ok++;
            console.log(`  ✓ ${p.slug} (#${r.apiId}, ${r.via}): ghép ${r.matched!.length} dòng → ${r.action}`);
            for (const u of r.unmatched!) console.log(`      · ${u.key}: ${u.reason}`);
          } catch (e) {
            if (e instanceof QuotaError) { console.log(`⏸ Dừng ở ${p.slug}: ${e.message} — chạy lại hôm sau để làm tiếp.`); break; }
            if (e instanceof AccountError) throw e;
            console.log(`  ✗ ${p.slug}: ${(e as Error).message}`);
          }
        }
        console.log(`Xong ${sum.ok} cầu thủ, ${sum.skipped} bỏ qua (giải nghệ trước các mùa này), không tìm thấy ${sum.notFound.length}, không có số liệu ${sum.noData.length}.`);
        console.log('Tiếp theo: npm run db:export');
      } finally { await db.close(); }
      return;
    }
    case 'status': {
      // /status không tính vào quota.
      const res: any = await client.get('/status');
      const s = Array.isArray(res) ? res[0] ?? res : res;
      console.log(JSON.stringify({ plan: s?.subscription?.plan, end: s?.subscription?.end, active: s?.subscription?.active, requests: s?.requests }, null, 2));
      return;
    }
    case 'teams': {
      if (!arg) throw new Error('Cần tên đội');
      const res = await client.get('/teams', { search: arg });
      return table(res.map((t: any) => ({ id: t.team.id, name: t.team.name, country: t.team.country, national: t.team.national })));
    }
    case 'leagues': {
      if (!arg) throw new Error('Cần tên giải');
      const res = await client.get('/leagues', { search: arg });
      return table(res.map((l: any) => ({ id: l.league.id, name: l.league.name, type: l.league.type, country: l.country?.name })));
    }
    case 'player': {
      if (!arg || arg.length < 4) throw new Error('Cần tên cầu thủ (ít nhất 4 ký tự)');
      if (!opt.team && !opt.league) throw new Error('API yêu cầu --team <mã đội> hoặc --league <mã giải> khi tìm theo tên');
      const res = await client.get('/players', { search: arg, team: opt.team, league: opt.league, season: opt.season ?? '2024' });
      return table(res.map((r: any) => ({
        id: r.player.id, name: r.player.name, born: r.player.birth?.date, nationality: r.player.nationality,
        team: r.statistics?.[0]?.team?.name, teamId: r.statistics?.[0]?.team?.id,
      })));
    }
    case 'add': {
      const playerId = Number(arg);
      if (!playerId) throw new Error('Cần mã cầu thủ: add <id> --seasons 2022-2024');
      const data = await seasonStats(playerId, needSeasons());
      if (!data.length) throw new Error('API không trả dữ liệu cho cầu thủ này ở các mùa đã chọn');
      const profile = data.at(-1)!.profile;
      const nationality = countryCode(profile.nationality ?? profile.birth?.country);
      if (!nationality) throw new Error(`Chưa nhận ra quốc tịch "${profile.nationality}" — thêm vào SPECIAL_COUNTRIES trong mapping.ts`);
      const national = opt.national ? Number(opt.national) : undefined;
      const allStats = data.flatMap((d) => d.stats);
      const ny = national ? await nationalYears(national, needSeasons()) : undefined;
      const seasons = buildRows(allStats, nationality, national, [], ny?.resolve).sort(bySeason);
      if (ny?.skipped.length) console.log(`Bỏ qua (trận đội tuyển trải qua nhiều năm, không tách được): ${ny.skipped.join('; ')}`);
      // CLB hiện tại = CLB ra sân nhiều nhất ở mùa mới nhất
      const lastClub = data.at(-1)!.stats
        .filter((s) => s.team?.id !== national && (s.games?.appearences ?? 0) > 0)
        .sort((a, b) => (b.games?.appearences ?? 0) - (a.games?.appearences ?? 0))[0]?.team;
      const pos = (opt.position ?? POSITION_GUESS[data.at(-1)!.stats[0]?.games?.position]) as Player['position'];
      const name = profile.name as string;
      save({
        slug: opt.slug ?? slugify(`${profile.firstname?.split(' ')[0] ?? ''} ${profile.lastname ?? name}`),
        name,
        fullName: [profile.firstname, profile.lastname].filter(Boolean).join(' ') || name,
        birthDate: profile.birth?.date,
        nationality,
        position: pos ?? 'ST',
        currentTeam: lastClub?.name ?? seasons.find((r) => r.teamType === 'club')?.team ?? '?',
        externalIds: {
          apiFootball: playerId,
          ...(lastClub ? { apiFootballTeam: lastClub.id } : {}),
          ...(national ? { apiFootballNational: national } : {}),
        },
        dataSource: { type: 'import', note: 'API-Football (api-sports.io). Không có hat-trick và bàn đá phạt theo mùa.', url: 'https://www.api-football.com', updatedAt: toISODate(new Date()) },
        seasons,
      } as Player);
      console.log('Kiểm tra lại: tên hiển thị, vị trí, chân thuận, và các mùa trước 2022 (gói Free không có).');
      return;
    }
    case 'backfill': {
      if (!arg) throw new Error('Cần slug: backfill <slug> --seasons 2022-2024');
      const file = join(PLAYERS_DIR, `${arg}.json`);
      const p = playerSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
      const playerId = Number(p.externalIds.apiFootball);
      if (!playerId) throw new Error(`${arg}: thiếu externalIds.apiFootball`);
      const national = p.externalIds.apiFootballNational ? Number(p.externalIds.apiFootballNational) : undefined;
      const data = await seasonStats(playerId, needSeasons());
      const ny = national ? await nationalYears(national, needSeasons()) : undefined;
      const fresh = buildRows(data.flatMap((d) => d.stats), p.nationality, national, p.seasons, ny?.resolve);
      if (ny?.skipped.length) console.log(`Bỏ qua (trận đội tuyển trải qua nhiều năm, không tách được): ${ny.skipped.join('; ')}`);
      const keys = new Set(fresh.map(rowKey));
      const kept = p.seasons.filter((r) => !keys.has(rowKey(r)));
      console.log(`Thay ${p.seasons.length - kept.length} dòng, thêm ${fresh.length - (p.seasons.length - kept.length)} dòng mới.`);
      save({ ...p, seasons: [...kept, ...fresh].sort(bySeason), dataSource: { ...p.dataSource, type: 'import', updatedAt: toISODate(new Date()) } });
      return;
    }
    default:
      throw new Error(`Lệnh không rõ "${cmd}". Chạy: npm run api-football -- help`);
  }
}

main()
  .catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  })
  .finally(() => client && console.log(`(đã dùng ${client.requests} request${client.dailyRemaining !== null ? `, còn ${client.dailyRemaining} hôm nay` : ''})`));
