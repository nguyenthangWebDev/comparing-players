import { describe, expect, it } from 'vitest';
import { packCards, pageList, unpackCards, type PlayerCard } from './player-cards';

describe('thẻ cầu thủ', () => {
  it('gói rồi mở ra y nguyên (kể cả kiến tạo thiếu, CLB trống, ký tự | trong tên)', () => {
    const cards: PlayerCard[] = [
      { slug: 'a', name: 'A | B', team: '', country: 'Bồ Đào Nha', position: 'Tiền đạo', group: 'fw', goals: 10, assists: null, apps: 20, national: 0, age: 30, from: 2010, to: 2020, trend: [1, 0, 9], life: '1927–2006 †', trophies: null, photo: 'c/c8/A.jpg' },
      { slug: 'b', name: 'Bé', team: 'Barça', country: 'X', position: 'Y', group: 'mf', goals: 0, assists: 3, apps: 1, national: 2, age: 19, from: 2024, to: 2026, trend: [], life: '', trophies: 7, photo: '' },
    ];
    const back = unpackCards(packCards(cards));
    expect(back[0]).toEqual({ ...cards[0], name: 'A   B' });
    expect(back[1]).toEqual(cards[1]);
  });

  it('danh sách trang có dấu … ở khoảng trống', () => {
    expect(pageList(0, 1)).toEqual([0]);
    expect(pageList(0, 5)).toEqual([0, 1, null, 4]);
    expect(pageList(2, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(pageList(5, 12)).toEqual([0, null, 4, 5, 6, null, 11]);
    // Khoảng trống chỉ 1 trang thì hiện luôn số trang đó thay vì "…"
    expect(pageList(3, 12)).toEqual([0, 1, 2, 3, 4, null, 11]);
  });
});
