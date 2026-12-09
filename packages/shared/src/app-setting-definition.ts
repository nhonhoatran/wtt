import { z } from 'zod';

export interface NumberSettingEditor {
  kind: 'number';
  min: number;
  max: number;
  unit: string;
}

export interface TextSettingEditor {
  kind: 'text';
  maxLength: number;
  /** An empty value is allowed (e.g. a link that hides its button when blank). */
  optional?: boolean;
}

export interface BooleanSettingEditor {
  kind: 'boolean';
}

export interface TimezoneSettingEditor {
  kind: 'timezone';
}

/** One value from a fixed list of options. */
export interface ChoiceSettingEditor {
  kind: 'choice';
  options: { value: string; label: string }[];
}

/** Picks one tournament (or none) from /admin/events. */
export interface EventSettingEditor {
  kind: 'event';
}

export interface JsonSettingEditor { kind: 'json' }

/** Vietnamese + English text pair; `nullable` lets both be left empty (stored as null). */
export interface BilingualTextSettingEditor {
  kind: 'bilingual-text';
  maxLength: number;
  nullable: boolean;
}

/** Ordered list of keys picked from `options`, each with optional VI/EN label overrides. */
export interface NavItemsSettingEditor {
  kind: 'nav-items';
  options: { value: string; label: string }[];
  maxItems: number;
  maxLabelLength: number;
}

/** List of {platform, url} rows with https-only urls. */
export interface SocialLinksSettingEditor {
  kind: 'social-links';
  platforms: { value: string; label: string }[];
  maxItems: number;
}

/** Uploaded image (media id or null); `purpose` is the media upload purpose. */
export interface MediaSettingEditor {
  kind: 'media';
  purpose: string;
  /** Sentence shown under the picker. */
  hint?: string;
  /** What "Mặc định" reads when the default is empty. */
  emptyLabel?: string;
}

export type AppSettingEditor =
  | NumberSettingEditor
  | TextSettingEditor
  | BooleanSettingEditor
  | TimezoneSettingEditor
  | EventSettingEditor
  | JsonSettingEditor
  | BilingualTextSettingEditor
  | NavItemsSettingEditor
  | SocialLinksSettingEditor
  | ChoiceSettingEditor
  | MediaSettingEditor;

export const APP_SETTING_GROUPS = [
  { key: 'event', label: 'Giải đấu' },
  { key: 'display', label: 'Hiển thị site công khai' },
  { key: 'media', label: 'Ảnh tải lên' },
  { key: 'players', label: 'Vận động viên' },
  { key: 'imports', label: 'Import Excel' },
  { key: 'auth', label: 'Đăng nhập & phiên' },
  { key: 'list', label: 'Danh sách' },
  { key: 'dashboard', label: 'Tổng quan' },
  { key: 'draw', label: 'Bốc thăm & nhánh đấu' },
  { key: 'ranking', label: 'Xếp hạng' },
  { key: 'publicAccess', label: 'Truy cập site công khai' },
  { key: 'content', label: 'Nội dung công khai' },
  { key: 'publicAccounts', label: 'Tài khoản người xem' },
  { key: 'membership', label: 'Hội viên' },
  { key: 'adminUi', label: 'Giao diện quản trị' },
  { key: 'payments', label: 'Thanh toán' },
] as const;
export type AppSettingGroupKey = (typeof APP_SETTING_GROUPS)[number]['key'];

export interface AppSettingDefinition<T extends z.ZodType = z.ZodType> {
  key: string;
  schema: T;
  defaultValue: z.infer<T>;
  description: string;
  /** Present only for settings shown on the admin /settings page. */
  group?: AppSettingGroupKey;
  label?: string;
  editor?: AppSettingEditor;
}

export function defineAppSetting<T extends z.ZodType>(def: AppSettingDefinition<T>): AppSettingDefinition<T> {
  return def;
}

/** Bounds are validation guard rails (e.g. no lockout threshold that locks everyone out), not business values. */
export function defineNumberSetting(def: {
  key: string;
  group: AppSettingGroupKey;
  label: string;
  description: string;
  unit: string;
  min: number;
  max: number;
  defaultValue: number;
}): AppSettingDefinition<z.ZodNumber> & { editor: NumberSettingEditor } {
  const { min, max, unit, ...rest } = def;
  return { ...rest, schema: z.number().int().min(min).max(max), editor: { kind: 'number' as const, min, max, unit } };
}
