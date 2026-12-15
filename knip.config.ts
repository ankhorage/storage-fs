import { createKnipConfig } from '@ankhorage/devtools/knip';

export default createKnipConfig({
  entry: ['src/index.ts', 'eslint.config.mjs', '.prettierrc.js', 'paradox.config.json'],
});
