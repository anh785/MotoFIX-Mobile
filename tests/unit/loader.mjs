import { register } from 'node:module';

globalThis.__DEV__ = true;
process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN =
  process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN || 'pk.test_token';

register('./hooks.mjs', import.meta.url);
