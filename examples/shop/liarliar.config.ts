import { defineConfig, envExample } from 'liarliar';

export default defineConfig({
  docs: ['docs/**/*.md'],
  code: ['src/**/*.ts'],
  values: [{ what: 'model', pattern: /\*\*(?<key>\w+)\*\* `(?<value>[^`]+)`/, from: ['MODEL_DEFAULTS'], complete: true }],
  files: { '.env.example': envExample() },
});
