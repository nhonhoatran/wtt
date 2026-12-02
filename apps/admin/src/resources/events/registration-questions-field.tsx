import { ArrowDownOutlined, ArrowUpOutlined, CloseOutlined, PlusOutlined } from '@ant-design/icons';
import { REGISTRATION_QUESTION_OPTIONS, REGISTRATION_QUESTIONS_MAX, questionTextLimits, type RegistrationQuestionType } from '@kamito/shared';
import { Button, Flex, Input, Select, Switch, Typography, theme } from 'antd';
import { newQuestionDraft, questionError, withLabel, type RegistrationQuestionDraft } from './registration-question-drafts';

const TYPE_LABELS: Record<RegistrationQuestionType, string> = {
  TEXT: 'Trả lời ngắn',
  PARAGRAPH: 'Đoạn văn',
  CHOICE: 'Chọn một',
  YES_NO: 'Có / Không',
  PHONE: 'Số điện thoại',
};
const TYPE_OPTIONS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));
const TYPE_SELECT_WIDTH = 160;
/** One line per option, each up to the option limit, plus its line break. */
const OPTIONS_TEXT_MAX = REGISTRATION_QUESTION_OPTIONS.max * (questionTextLimits.option + 1);

/** Form rule of the list: the first row that cannot be saved names itself. */
export const questionsRule = {
  validator: (_: unknown, rows?: RegistrationQuestionDraft[]) => {
    const list = rows ?? [];
    const index = list.findIndex((row) => questionError(row) !== null);
    return index < 0 ? Promise.resolve() : Promise.reject(new Error(`Câu hỏi ${index + 1}: ${questionError(list[index]!)}`));
  },
};

interface Props {
  value?: RegistrationQuestionDraft[];
  onChange?: (value: RegistrationQuestionDraft[]) => void;
}

/** Controlled list of the organizer's questions (same shape as the other list editors); existing ids ride along, new rows have none. */
export function RegistrationQuestionsField({ value = [], onChange }: Props) {
  const { token } = theme.useToken();
  const emit = (next: RegistrationQuestionDraft[]) => onChange?.(next);
  const patch = (index: number, change: Partial<RegistrationQuestionDraft>) => emit(value.map((row, i) => (i === index ? { ...row, ...change } : row)));
  const move = (from: number, to: number) => {
    const next = [...value];
    const [item] = next.splice(from, 1);
    if (item) next.splice(to, 0, item);
    emit(next);
  };
  const full = value.length >= REGISTRATION_QUESTIONS_MAX;

  return (
    <Flex vertical gap="small">
      {value.map((row, index) => {
        const n = index + 1;
        const name = row.label.trim() || `câu hỏi ${n}`;
        return (
          <Flex
            key={row.key}
            vertical
            gap="small"
            style={{ padding: token.paddingXS, border: `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`, borderRadius: token.borderRadius }}
          >
            <Flex gap="small" align="center" wrap>
              <Typography.Text type="secondary">{n}.</Typography.Text>
              <Select
                value={row.type}
                options={TYPE_OPTIONS}
                onChange={(type: RegistrationQuestionType) => patch(index, { type })}
                style={{ width: TYPE_SELECT_WIDTH, flex: 'none' }}
                aria-label={`Loại câu hỏi ${n}`}
              />
              <Input
                value={row.label}
                maxLength={questionTextLimits.label}
                placeholder="Nội dung câu hỏi"
                onChange={(event) => emit(value.map((item, i) => (i === index ? withLabel(item, event.target.value) : item)))}
                style={{ flex: '1 1 200px', width: 'auto' }}
                aria-label={`Câu hỏi ${n}`}
              />
              <Flex gap="small" align="center">
                <Switch checked={row.required} onChange={(required) => patch(index, { required })} aria-label={`Bắt buộc: câu hỏi ${n}`} />
                <Typography.Text>Bắt buộc</Typography.Text>
              </Flex>
              <Flex gap={2}>
                <Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={index === 0} onClick={() => move(index, index - 1)} aria-label={`Đưa lên: ${name}`} />
                <Button type="text" size="small" icon={<ArrowDownOutlined />} disabled={index === value.length - 1} onClick={() => move(index, index + 1)} aria-label={`Đưa xuống: ${name}`} />
                <Button type="text" size="small" danger icon={<CloseOutlined />} onClick={() => emit(value.filter((_, i) => i !== index))} aria-label={`Xóa: ${name}`} />
              </Flex>
            </Flex>
            {row.type === 'CHOICE' && (
              <Input.TextArea
                value={row.optionsText}
                rows={3}
                maxLength={OPTIONS_TEXT_MAX}
                onChange={(event) => patch(index, { optionsText: event.target.value })}
                placeholder="Mỗi dòng một lựa chọn"
                aria-label={`Lựa chọn của câu hỏi ${n}`}
              />
            )}
          </Flex>
        );
      })}
      <Flex align="center" gap="small">
        <Button icon={<PlusOutlined />} disabled={full} onClick={() => emit([...value, newQuestionDraft()])}>
          Thêm câu hỏi
        </Button>
        {full && <Typography.Text type="secondary">Đã đủ {REGISTRATION_QUESTIONS_MAX} câu hỏi.</Typography.Text>}
      </Flex>
    </Flex>
  );
}
