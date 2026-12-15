import type { DataProvider } from './types';
import { demoProvider } from './demo';
import { apiFootballProvider } from './api-football/provider';

export const PROVIDERS: Record<string, DataProvider> = {
  demo: demoProvider,
  'api-football': apiFootballProvider,
};
