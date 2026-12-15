import type { Match, Player } from '../../src/lib/schema';

export interface FetchRequest {
  players: Player[];
  /** Khoảng ngày (UTC, gồm cả hai đầu) cần lấy các trận ĐÃ KẾT THÚC. */
  since: string;
  until: string;
  /** Báo điều cần người xem (không phải lỗi): giải chưa ánh xạ, thiếu mã... */
  warn?: (msg: string) => void;
}

/**
 * Nhà cung cấp dữ liệu. Muốn đổi nguồn (API-Football, Sportmonks, nhập tay...) chỉ cần
 * viết một lớp mới trả về Match[] theo schema chung — phần còn lại của luồng giữ nguyên.
 */
export interface DataProvider {
  readonly name: string;
  fetchMatches(req: FetchRequest): Promise<Map<string, unknown[]>>;
}
