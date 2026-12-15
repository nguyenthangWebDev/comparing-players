/**
 * Đọc mục "Honours" và chiều cao trong wikitext Wikipedia (tiếng Anh).
 *
 * Danh hiệu tập thể: mỗi năm/mùa ghi sau tên giải là một lần vô địch. Không tính:
 *   - á quân, hạng ba/tư, huy chương bạc/đồng,
 *   - đội trẻ (U20, U23…), phần huấn luyện viên, huân chương/danh hiệu nhà nước,
 *   - giải cá nhân ngoài Quả bóng Vàng / Cầu thủ hay nhất FIFA / Chiếc giày Vàng châu Âu.
 * Không có mục Honours → null (thiếu ≠ 0).
 */

const YEAR = /\b(1[89]\d{2}|20\d{2})(?:\s*[–-]\s*\d{2,4})?\b/g;
const NOT_WON = /runner|runners-up|third|fourth|second place|finalist|silver|bronze|semi-final|nomin|shortlist|\d+(?:st|nd|rd|th) place/i;
/** Năm kèm thứ hạng bầu chọn: "1998 (6th place)", "2001 (nominated)" */
const PLACED = /^\s*\((?:\d+(?:st|nd|rd|th)|runner|second|third|nomin|shortlist)/i;
/** Dòng kỷ lục/ghi chú, không phải danh hiệu: "First Australian to score at three World Cups: …" */
const NOT_TITLE = /^(first|most|only|oldest|youngest|record|highest|longest|fastest|top scorer in)\b/i;
/** "Sweden's only player…" — nhưng "Emperor's Cup", "King's Cup" là cúp thật */
const POSSESSIVE_NOTE = (name) => /^[\p{L} .-]+'s\s/iu.test(name) && !/\b(men|women)'s\b/i.test(name) && !/\b(cup|trophy|shield|league|championship)$/i.test(name);
const YOUTH = /\bU-?\d{2}\b|under-\d{2}|youth|junior|reserves?\b|\bB team\b|olympic team/i;
/** Tên giải cá nhân lọt vào nhóm đội (trang thiếu tiêu đề "Individual") */
const AWARD = /top (?:goal)?scorer|player of|team of|best|award|golden|\bball\b|\bboot\b|\bshoe\b|squad|\bxi\b|all-star|dream team|of the (?:year|season|month|tournament)|assist/i;
const SKIP_SUB = /manag|coach|order|decorat|record|personal life|state/i;

/** Bỏ chú thích, mẫu, liên kết → chữ thường đọc được. */
export function plain(s) {
  let t = s.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  // Mẫu lồng nhau: lặp vài lần từ trong ra ngoài
  for (let i = 0; i < 4; i++) t = t.replace(/\{\{[^{}]*\}\}/g, '');
  return t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:[^\s\]]+\s?([^\]]*)\]/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/'''?/g, '').replace(/&nbsp;|&ndash;/g, ' ').trim();
}

const CUPLIKE = /cup|copa|coppa|pokal|coupe|taça|ta[cç]a|beker|shield|trophy|troph[ée]e|champions|europa|nations|conference|intertoto|recopa|charity|community|playoff|super ?cup|supercopa|supercoppa|supercoupe|supertaça|play-off|second division|segunda|s[eé]rie b|campeonato (?!brasileiro)|state|estadual|2\. bundesliga|ligue 2|eerste divisie|championship/i;
const LEAGUE = /league|liga|serie a|bundesliga|ligue 1|eredivisie|premiership|first division|division 1|primera divisi|brasileir|campeonato brasileiro|süper lig|superliga|super league|pro league|eliteserien|allsvenskan|ekstraklasa|nemzeti bajnoks|hungarian championship|j1|persian gulf|primeira|major league soccer|stars league|botola|egyptian premier/i;

/** Phân loại một dòng danh hiệu tập thể (tên giải, chữ hiển thị). */
export function classify(name) {
  const n = name.toLowerCase();
  if (/supporters'? shield/.test(n)) return 'league';
  if (/club world cup|intercontinental|world club/.test(n)) return 'other';
  if (/(fifa )?world cup/.test(n) && !/confederations|qualif|u-?\d|youth|golden|team|dream|all-star/.test(n)) return 'worldCup';
  if (/european championship|uefa euro\b|^euro \d|copa am[eé]rica|africa(n)? cup of nations|asian cup|gold cup|concacaf championship|ofc nations cup/.test(n)) return 'intlMajor';
  if (/^(uefa )?champions league$|uefa champions league|european cup(?!\s*winners)|copa libertadores|caf champions league|afc champions league|concacaf champions/.test(n) && !/women|youth|elite|two|gcc|arab|gulf/.test(n)) return 'continental';
  if (LEAGUE.test(n) && !CUPLIKE.test(n)) return 'league';
  return 'other';
}

/**
 * @returns {{ trophies: number, league: number, continental: number, worldCup: number, intlMajor: number,
 *   ballonDor: number, worldBest: number, goldenShoe: number } | null}
 */
export function parseHonours(wikitext) {
  const start = wikitext.search(/^==\s*Hono(?:u)?rs\b[^=]*==\s*$/m);
  if (start < 0) return null;
  const rest = wikitext.slice(start).split('\n').slice(1);
  const out = { trophies: 0, league: 0, continental: 0, worldCup: 0, intlMajor: 0, ballonDor: 0, worldBest: 0, goldenShoe: 0 };
  let group = 'team';
  let skipSub = false;
  let inIndividual = false;
  for (const raw of rest) {
    if (/^==[^=]/.test(raw)) break;
    const sub = raw.match(/^===+\s*(.*?)\s*===+\s*$/);
    if (sub) {
      skipSub = SKIP_SUB.test(sub[1]);
      inIndividual = /individual/i.test(sub[1]);
      group = inIndividual ? 'individual' : 'team';
      continue;
    }
    if (skipSub) continue;
    const head = raw.match(/^(?:\s|&nbsp;)*'''(.+?)'''/);
    if (head && !raw.trim().startsWith('*')) {
      const h = plain(head[1]);
      // Trong mục ===Individual===, tiêu đề '''Player''' vẫn là cá nhân; '''Manager''' thì bỏ
      group = SKIP_SUB.test(h) || YOUTH.test(h) ? 'skip' : inIndividual || /individual/i.test(h) ? 'individual' : 'team';
      continue;
    }
    // Chỉ dòng gạch đầu cấp 1 (dòng "**" là chi tiết của dòng trên)
    if (!/^\*(?!\*)/.test(raw) || group === 'skip') continue;
    const line = plain(raw.slice(1));
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const name = line.slice(0, colon).trim();
    // Giải trao hồi tố (France Football 2016 "nouveau palmarès") không tính
    if (/nouveau palmar|retroactiv/i.test(line)) continue;
    if (NOT_WON.test(name) || NOT_TITLE.test(name) || POSSESSIVE_NOTE(name) || name.split(/\s+/).length > 12) continue;
    // "1998; runner-up: 2006" / "runner-up 2018, third place 2022": bỏ phần năm sau chữ á quân… trong từng đoạn ";"
    // Bỏ trước các cụm "năm (thứ hạng/á quân/đề cử)", rồi mới cắt phần sau chữ "runner-up"… trong từng đoạn
    const years = line.slice(colon + 1)
      .replace(/\b\d{1,2}(?:st|nd|rd|th)(?:\s+place)?\s*\([^)]*\)/gi, '') // "26th (2021)"
      .replace(/\b(?:1[89]\d{2}|20\d{2})(?:\s*[–-]\s*\d{2,4})?\s*\(([^)]*)\)/g, (all, inner) => (NOT_WON.test(inner) || PLACED.test(`(${inner})`) ? '' : all))
      .split(';').map((seg) => {
      const i = seg.search(NOT_WON);
      return i < 0 ? seg : seg.slice(0, i);
    }).join(';');
    const n = [...years.matchAll(YEAR)].filter((m) => !PLACED.test(years.slice(m.index + m[0].length))).length;
    const names = name.split('/').map((x) => x.trim());
    const any = (re) => names.some((x) => re.test(x));
    if (!n) continue;
    if (group === 'individual') {
      // Dòng gộp "FIFA World Player/FIFA Ballon d'Or/The Best" là giải của FIFA → worldBest, không cộng vào Quả bóng Vàng
      if (any(/^fifa world player of the year$|^the best fifa men's player$|^best fifa men's player$/i)) out.worldBest += n;
      else if (any(/^(fifa )?ballon d'or$/i)) out.ballonDor += n;
      else if (any(/^european golden (shoe|boot)$/i)) out.goldenShoe += n;
      continue;
    }
    if (YOUTH.test(name) || AWARD.test(name)) continue;
    out.trophies += n;
    const k = classify(name);
    if (k !== 'other') out[k] += n;
  }
  return out;
}

/** Chiều cao (cm) trong infobox; không đọc được → undefined. */
export function parseHeight(wikitext) {
  const line = wikitext.match(/^\s*\|\s*height\s*=([^\n]*)/m)?.[1];
  if (!line) return undefined;
  const s = line.replace(/<ref[\s\S]*$/i, '');
  const m = s.match(/(?:m\s*=\s*|\|\s*|^\s*)([12][.,]\d{1,2})\s*(?:\|\s*)?m?\b/) ?? s.match(/\b([12][.,]\d{2})\s*m\b/);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 100);
  const cm = s.match(/\b(1[5-9]\d|20\d)\s*cm\b/);
  if (cm) return Number(cm[1]);
  const ft = s.match(/ft\s*=\s*(\d)\s*\|\s*in\s*=\s*(\d{1,2}(?:\.\d)?)/);
  if (ft) return Math.round((Number(ft[1]) * 12 + Number(ft[2])) * 2.54);
  return undefined;
}
