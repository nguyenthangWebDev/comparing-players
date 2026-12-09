/**
 * Chuỗi giao diện. Hiện chỉ có tiếng Việt; thêm ngôn ngữ = thêm một dictionary cùng khóa
 * (TypeScript sẽ báo lỗi nếu thiếu khóa) rồi sinh route /en/... (xem docs/DESIGN.md).
 */
const vi = {
  'site.name': 'So Sánh Cầu Thủ',
  'site.tagline': 'Chọn 2 cầu thủ bất kỳ — so sánh mọi con số, ở cùng độ tuổi, cùng giải đấu.',
  'nav.home': 'Trang chủ',
  'nav.players': 'Cầu thủ',
  'nav.about': 'Phương pháp',
  'picker.left': 'Cầu thủ 1',
  'picker.right': 'Cầu thủ 2',
  'picker.swap': 'Đổi bên',
  'picker.go': 'So sánh',
  'picker.same': 'Hãy chọn 2 cầu thủ khác nhau',
  'home.popular': 'Cặp so sánh',
  'home.players': 'Tất cả cầu thủ',
  'filter.scope': 'Phạm vi',
  'filter.scope.all': 'Tất cả',
  'filter.scope.club': 'CLB',
  'filter.scope.national': 'Đội tuyển',
  'filter.competition': 'Giải đấu',
  'filter.comp.all': 'Mọi giải',
  'filter.comp.league': 'VĐQG',
  'filter.comp.continental': 'Cúp châu lục',
  'filter.comp.cups': 'Cúp quốc nội',
  'filter.comp.intl_tournament': 'Giải đấu quốc tế',
  'filter.friendlies': 'Tính giao hữu',
  'filter.sameAge': 'Cùng độ tuổi',
  'filter.sameAge.hint': 'Chỉ tính các mùa bắt đầu khi cả hai chưa quá {age} tuổi',
  'filter.reset': 'Đặt lại',
  'share.copy': 'Sao chép link',
  'share.copied': 'Đã sao chép!',
  'compare.summary': 'Tổng quan',
  'compare.chart': 'Bàn thắng cộng dồn theo tuổi',
  'compare.chart.desc': 'Ai ghi bàn nhanh hơn ở cùng một độ tuổi?',
  'compare.seasons': 'Chi tiết theo mùa',
  'compare.empty': 'Không có dữ liệu cho bộ lọc này',
  'compare.wins': 'thắng {n}/{total} chỉ số',
  'group.volume': 'Số lượng',
  'group.efficiency': 'Hiệu suất',
  'group.advanced': 'Nâng cao',
  'metric.goals': 'Bàn thắng',
  'metric.assists': 'Kiến tạo',
  'metric.ga': 'Bàn thắng + kiến tạo',
  'metric.apps': 'Số trận',
  'metric.hatTricks': 'Hat-trick',
  'metric.freeKickGoals': 'Bàn đá phạt',
  'metric.penaltyGoals': 'Bàn phạt đền',
  'metric.goalsPerGame': 'Bàn/trận',
  'metric.minutesPerGoal': 'Phút/bàn',
  'metric.gaPer90': '(Bàn + kiến tạo)/90 phút',
  'metric.npgPer90': 'Bàn không tính penalty/90 phút',
  'metric.xg': 'xG (bàn thắng kỳ vọng)',
  'metric.goalsMinusXg': 'Bàn thắng − xG',
  'metric.xa': 'xA (kiến tạo kỳ vọng)',
  'metric.lowerBetter': 'thấp hơn là tốt hơn',
  'table.season': 'Mùa',
  'table.team': 'Đội',
  'table.age': 'Tuổi',
  'table.apps': 'Trận',
  'table.minutes': 'Phút',
  'table.goals': 'Bàn',
  'table.assists': 'KT',
  'table.total': 'Tổng',
  'player.age': '{age} tuổi',
  'player.born': 'Sinh ngày',
  'player.nationality': 'Quốc tịch',
  'player.position': 'Vị trí',
  'player.team': 'Đội hiện tại',
  'player.compareWith': 'So sánh với',
  'player.career': 'Sự nghiệp',
  'data.demo': 'Dữ liệu minh họa — cầu thủ hư cấu, số liệu không có thật.',
  'data.updated': 'Cập nhật: {date}',
  'data.disclaimer': 'Mặc định không tính trận giao hữu. Mùa giải kiểu châu Âu tính từ 1/8, mùa theo năm tính từ 1/1.',
} as const;

export type I18nKey = keyof typeof vi;
export type Dict = Record<I18nKey, string>;

export const dictionaries: Record<'vi', Dict> = { vi };
export type Lang = keyof typeof dictionaries;
export const DEFAULT_LANG: Lang = 'vi';

export function t(key: I18nKey | string, vars: Record<string, string | number> = {}, lang: Lang = DEFAULT_LANG): string {
  const s = (dictionaries[lang] as Record<string, string>)[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

/** Định dạng ngày theo ngôn ngữ, ví dụ "09/12/2026". */
export function formatDate(iso: string, lang: Lang = DEFAULT_LANG): string {
  return new Date(iso + 'T00:00:00Z').toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-GB', { timeZone: 'UTC' });
}
