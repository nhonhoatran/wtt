import { tokens, type Tokens } from './tokens.js';
import { siteTokens, type SiteThemeName } from './site-themes.js';

const kebab = (value: string) => value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

export function buildCssVariables(source: Tokens = tokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(source.color)) vars[`--color-${kebab(name)}`] = value;
  for (const [name, value] of Object.entries(source.radius)) vars[`--radius-${kebab(name)}`] = `${value}px`;
  for (const [name, value] of Object.entries(source.space)) vars[`--space-${kebab(name)}`] = `${value}px`;
  for (const [name, value] of Object.entries(source.layout)) vars[`--layout-${kebab(name)}`] = `${value}px`;
  vars['--font-family'] = source.font.family;
  for (const [name, value] of Object.entries(source.shadow)) vars[`--shadow-${kebab(name)}`] = value;
  return vars;
}

/** Scoped overrides only: importing this stylesheet has no effect on CLASSIC/admin. */
export function buildThemeCssText(name: Exclude<SiteThemeName, 'CLASSIC'>): string {
  const base = buildCssVariables(), variant = buildCssVariables(siteTokens(name));
  const lines = Object.entries(variant).filter(([key, value]) => base[key] !== value).map(([key, value]) =>
    `  ${key}: ${key === '--font-family' ? "var(--font-site-national), system-ui, -apple-system, 'Segoe UI', sans-serif" : value};`);
  lines.push('  font-family: var(--font-family);');
  return `:root[data-site-theme="${name.toLowerCase()}"] {\n${lines.join('\n')}\n}\n`;
}

export function buildCssText(source: Tokens = tokens): string {
  const lines = Object.entries(buildCssVariables(source)).map(([name, value]) => `  ${name}: ${value};`);
  return `:root {\n${lines.join('\n')}\n}\n`;
}
