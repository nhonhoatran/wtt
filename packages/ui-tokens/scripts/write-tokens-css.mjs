import { mkdirSync, writeFileSync } from 'node:fs';
import { buildCssText, buildThemeCssText } from '../dist/build-css-variables.js';

mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('../dist/tokens.css', import.meta.url), buildCssText());
writeFileSync(new URL('../dist/site-themes.css', import.meta.url), buildThemeCssText('NATIONAL'));
