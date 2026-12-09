import type { AppSettingEditor } from '@kamito/shared';
import { Button, Form, Space, Tag } from 'antd';
import type { Rule } from 'antd/es/form';
import type { ReactNode } from 'react';
import {
  BooleanSettingEditor,
  ChoiceSettingEditor,
  EventSettingEditor,
  NumberSettingEditor,
  JsonSettingEditor,
  TextSettingEditor,
  TimezoneSettingEditor,
} from './settings-editors/setting-value-editors';
import { useCopy } from '../i18n/define-copy';
import { SETTINGS_COPY } from './settings-copy';
import { MediaUploadField } from '../components/media-upload-field';
import { BilingualTextSettingEditor } from './settings-editors/bilingual-text-setting-editor';
import { NavItemsSettingEditor } from './settings-editors/nav-items-setting-editor';
import { SocialLinksSettingEditor } from './settings-editors/social-links-setting-editor';
import { validateBilingual, validateNavItems, validateSocialLinks, type BilingualValue, type NavItemValue, type SocialLinkValue } from './settings-editors/structured-setting-validation';

type SettingsText = (typeof SETTINGS_COPY)['vi'];

export type SettingValue = unknown;

export interface SettingView {
  key: string;
  group: string;
  label: string;
  description: string;
  editor: AppSettingEditor;
  defaultValue: unknown;
  value: unknown;
  isDefault: boolean;
  updatedAt: string | null;
}

function renderEditor(editor: AppSettingEditor, settingKey: string, label: string): ReactNode {
  switch (editor.kind) {
    case 'number':
      return <NumberSettingEditor min={editor.min} max={editor.max} unit={editor.unit} />;
    case 'text':
      return <TextSettingEditor maxLength={editor.maxLength} />;
    case 'boolean':
      return <BooleanSettingEditor />;
    case 'timezone':
      return <TimezoneSettingEditor />;
    case 'event':
      return <EventSettingEditor />;
    case 'json':
      return <JsonSettingEditor settingKey={settingKey} />;
    case 'choice':
      return <ChoiceSettingEditor options={editor.options} />;
    case 'bilingual-text':
      return <BilingualTextSettingEditor maxLength={editor.maxLength} nullable={editor.nullable} label={label} />;
    case 'nav-items':
      return <NavItemsSettingEditor options={editor.options} maxItems={editor.maxItems} />;
    case 'social-links':
      return <SocialLinksSettingEditor platforms={editor.platforms} maxItems={editor.maxItems} />;
    case 'media':
      return <MediaUploadField purpose={editor.purpose} hint={editor.hint} />;
  }
}

function describeDefault(item: SettingView, t: SettingsText): string {
  const { editor, defaultValue } = item;
  if (editor.kind === 'boolean') return defaultValue ? t.on : t.off;
  if (editor.kind === 'event') return defaultValue ? String(defaultValue) : t.auto;
  if (editor.kind === 'text' && defaultValue === '') return t.empty;
  if (editor.kind === 'number') return `${defaultValue} ${editor.unit}`;
  if (editor.kind === 'choice') return editor.options.find((option) => option.value === defaultValue)?.label ?? String(defaultValue);
  if (editor.kind === 'bilingual-text') {
    const text = defaultValue as { vi: string; en: string } | null;
    return text ? `${text.vi} / ${text.en}` : t.emptyHidden;
  }
  if (editor.kind === 'nav-items') {
    return (defaultValue as { key: string }[]).map((item) => editor.options.find((option) => option.value === item.key)?.label ?? item.key).join(', ');
  }
  if (editor.kind === 'media') return editor.emptyLabel ?? t.empty;
  if (editor.kind === 'social-links') return (defaultValue as unknown[]).length === 0 ? t.noLinks : t.links((defaultValue as unknown[]).length);
  return String(defaultValue);
}

const toRule = (check: (value: unknown) => string | null): Rule[] => [
  { validator: (_: unknown, value: unknown) => { const message = check(value); return message ? Promise.reject(new Error(message)) : Promise.resolve(); } },
];

function ruleFor(editor: AppSettingEditor, label: string, t: SettingsText): Rule[] {
  if (editor.kind === 'number') {
    return [
      { required: true, message: t.enterValue },
      { type: 'number' as const, min: editor.min, max: editor.max, message: t.range(editor.min, editor.max, editor.unit) },
    ];
  }
  if (editor.kind === 'bilingual-text') return toRule((value) => validateBilingual(value as BilingualValue | null, { maxLength: editor.maxLength, nullable: editor.nullable, fieldName: label.toLowerCase() }));
  if (editor.kind === 'nav-items') return toRule((value) => validateNavItems(value as NavItemValue[], editor));
  if (editor.kind === 'social-links') return toRule((value) => validateSocialLinks(value as SocialLinkValue[], editor));
  if (editor.kind === 'text' && editor.optional) return [];
  if (editor.kind === 'text' || editor.kind === 'timezone' || editor.kind === 'choice') return [{ required: true, message: t.enterValue }];
  return [];
}

export function SettingField({ item, onReset }: { item: SettingView; onReset: () => void }) {
  const t = useCopy(SETTINGS_COPY);
  return (
    <Form.Item
      label={
        <Space size="small">
          {item.label}
          {!item.isDefault && <Tag color="gold">{t.changed}</Tag>}
        </Space>
      }
      extra={
        <Space size="small" wrap>
          <span>{item.description}</span>
          <span>{t.defaultIs(describeDefault(item, t))}</span>
          {!item.isDefault && (
            <Button type="link" size="small" onClick={onReset} style={{ padding: 0 }}>
              {t.restoreDefault}
            </Button>
          )}
        </Space>
      }
    >
      <Form.Item name={item.key} noStyle valuePropName={item.editor.kind === 'boolean' ? 'checked' : 'value'} rules={ruleFor(item.editor, item.label, t)}>
        {renderEditor(item.editor, item.key, item.label)}
      </Form.Item>
    </Form.Item>
  );
}
