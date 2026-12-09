import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { player } from './lib/schema';

// Mỗi file src/data/players/<slug>.json là một cầu thủ.
// Dữ liệu sai schema sẽ làm build lỗi ngay — không bao giờ lên production.
const players = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/data/players' }),
  schema: player,
});

export const collections = { players };
