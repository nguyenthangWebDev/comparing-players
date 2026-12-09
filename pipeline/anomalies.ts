/**
 * Kiểm tra bất thường. Trận bị gắn cờ KHÔNG được áp dụng mà nằm chờ người duyệt
 * (pipeline/review/pending.json) — thà chậm một ngày còn hơn đăng số sai.
 */
import type { Match, Player } from '../src/lib/schema';
import { seasonFormat } from './dates';

export function findAnomalies(player: Player, m: Match, today: string): string[] {
  const reasons: string[] = [];
  if (m.goals > 5) reasons.push(`ghi ${m.goals} bàn trong một trận`);
  if (m.assists > 5) reasons.push(`${m.assists} kiến tạo trong một trận`);
  if (m.minutes > 125) reasons.push(`${m.minutes} phút`);
  if (m.minutes === 0 && m.goals + m.assists > 0) reasons.push('có bàn/kiến tạo nhưng 0 phút');
  if (m.date > today) reasons.push('ngày trận ở tương lai');
  const ageYears = (Date.parse(m.date) - Date.parse(player.birthDate)) / (365.2425 * 864e5);
  if (ageYears < 15) reasons.push(`cầu thủ mới ${ageYears.toFixed(1)} tuổi`);

  if (m.teamType === 'club') {
    const known = player.seasons.some((r) => r.teamType === 'club' && r.team === m.team);
    if (!known) reasons.push(`đội mới "${m.team}" (chuyển nhượng?) — duyệt và cập nhật currentTeam`);
    const teamRows = player.seasons.filter((r) => r.team === m.team);
    if (teamRows.length && teamRows.every((r) => seasonFormat(r.season) !== seasonFormat(m.season))) {
      reasons.push(`định dạng mùa "${m.season}" khác các mùa trước của ${m.team}`);
    }
  } else if (m.team !== player.nationality) {
    reasons.push(`đội tuyển "${m.team}" khác quốc tịch "${player.nationality}"`);
  }
  // Giải chưa từng có với cầu thủ này: loại giải có thể bị đoán sai → để người xem trước.
  const knownComp = player.seasons.some((r) => r.teamType === m.teamType && r.competition === m.competition);
  if (!knownComp) reasons.push(`giải mới "${m.competition}" (xếp loại ${m.competitionType}) — kiểm tra loại giải`);
  return reasons;
}
