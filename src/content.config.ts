import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { matchLog, player } from './lib/schema';

// Mỗi file src/data/players/<slug>.json là một cầu thủ.
// Dữ liệu sai schema sẽ làm build lỗi ngay — không bao giờ lên production.
const players = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/data/players' }),
  schema: player,
});

// Nhật ký trận do luồng cập nhật hằng ngày ghi (src/data/matches/<slug>.json).
const matches = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/data/matches' }),
  schema: matchLog,
});

export const collections = { players, matches };
