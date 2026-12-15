import { describe, expect, it } from 'vitest';
import { classify, parseHeight, parseHonours } from './wiki-honours.mjs';

const page = `
==Career statistics==
x
==Honours==
===Player===
'''Barcelona'''<ref name="a" />
* [[La Liga]]: [[2004–05 La Liga|2004–05]], 2005–06<ref>x</ref>
* [[Copa del Rey]]: 2009, 2012
* [[UEFA Champions League]]: 2006, 2009; runner-up: 2007
* [[UEFA Champions League]] runner-up: 2015
* [[FIFA Club World Cup]]: 2009
** detail line: 2009
'''Argentina U20'''
* [[FIFA U-20 World Cup]]: 2005
'''Argentina'''
* [[FIFA World Cup]]: 2022; runner-up 2014, third place 2010
* [[Copa América]]: 2021, 2024
===Manager===
'''Ajax'''
* [[Eredivisie]]: 1990
===Individual===
'''Player'''
* [[Ballon d'Or]]/[[FIFA Ballon d'Or]]: 2009, 2010
* [[European Golden Shoe]]: 2010
* [[Ballon d'Or]] runner-up: 2008
* [[Premier League Player of the Month]]: January 2015
==See also==
* [[FIFA World Cup]]: 1990
`;

describe('parseHonours', () => {
  it('đếm danh hiệu đội một, bỏ á quân, đội trẻ, HLV, dòng chi tiết', () => {
    expect(parseHonours(page)).toEqual({
      trophies: 10, league: 2, continental: 2, worldCup: 1, intlMajor: 2, ballonDor: 2, worldBest: 0, goldenShoe: 1,
    });
  });
  it('bỏ thứ hạng bầu chọn, đề cử, dòng kỷ lục; giải gộp của FIFA không cộng vào Quả bóng Vàng', () => {
    const w = `==Honours==
'''Club'''
* [[Serie A]]: 2001
* [[Football League Cup]]: 2006
* [[Emperor's Cup]]: 2011
* First Australian to score at three [[FIFA World Cup]]s: 2006, 2010, 2014
* Sweden's only player to score in three consecutive [[UEFA European Championship]] tournaments: 2004, 2008 and 2012
&nbsp;'''Individual'''
* [[Eredivisie]] top assist provider: 2015
* [[Ballon d'Or]]: Winner: 1966; runner-up: 1967, 1968; nominated: 1960
* [[Ballon d'Or]]: 1996 (26th place), 2000 (24th place)
* [[Ballon d'Or]]: 26th (2021), 27th (2023)
* [[Ballon d'Or]]: 1978 - Le nouveau palmarès (the new winners)
* [[FIFA World Player of the Year]]/[[FIFA Ballon d'Or]]/[[The Best FIFA Men's Player]]: 2009, 2010, 2019
* [[The Best FIFA Men's Player]]: 2016, 2017
`;
    expect(parseHonours(w)).toMatchObject({ trophies: 3, league: 1, worldCup: 0, intlMajor: 0, ballonDor: 1, worldBest: 5 });
  });
  it('không có mục Honours → null (thiếu ≠ 0)', () => {
    expect(parseHonours('==Career==\nx')).toBeNull();
  });
  it('phân loại tên giải', () => {
    expect(classify('Premier League')).toBe('league');
    expect(classify('EFL Cup')).toBe('other');
    expect(classify('UEFA Europa League')).toBe('other');
    expect(classify('UEFA Nations League')).toBe('other');
    expect(classify('MLS Supporters\' Shield')).toBe('league');
    expect(classify('European Cup')).toBe('continental');
    expect(classify('European Cup Winners\' Cup')).toBe('other');
    expect(classify('FIFA Club World Cup')).toBe('other');
    expect(classify('UEFA European Championship')).toBe('intlMajor');
    expect(classify('GCC Champions League')).toBe('other');
    expect(classify('Campeonato Mineiro')).toBe('other');
    expect(classify('Campeonato Brasileiro Série A')).toBe('league');
    expect(classify('Campeonato Brasileiro Série B')).toBe('other');
    expect(classify('CAF Champions League')).toBe('continental');
  });
});

describe('parseHeight', () => {
  it.each([
    ['| height = 1.70 m', 170],
    ['| height = {{convert|1.87|m|order=flip}}', 187],
    ['| height = {{height|m=1.95}}', 195],
    ['|height = 1.72m', 172],
    ['| height = {{height|ft=5|in=9}}', 175],
    ['| position = Forward', undefined],
  ])('%s → %s', (line, cm) => expect(parseHeight(line)).toBe(cm));
});
