import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newQuestionDraft,
  optionsOfText,
  questionError,
  questionsChanged,
  splitQuestionErrors,
  toFieldErrors,
  toQuestionDrafts,
  toQuestionsBody,
  withLabel,
} from '../src/resources/events/registration-question-drafts.ts';

const stored = [
  { id: 'abcd1234', label: 'Size áo', labelEn: 'Shirt size', type: 'CHOICE', required: true, options: ['S', 'M'] },
  { id: 'efgh5678', label: 'Điện thoại', labelEn: null, type: 'PHONE', required: false },
];
const NFC = 'Th\u1ebf';
const NFD = NFC.normalize('NFD');
assert.notEqual(NFD, NFC, 'the fixture must really be decomposed');

test('options are composed before the duplicate check and before they are sent', () => {
  assert.deepEqual(optionsOfText(` ${NFD} \n\n M `), [NFC, 'M']);
  const draft = { ...newQuestionDraft(), label: 'Q', type: 'CHOICE', optionsText: `${NFC}\n${NFD}` };
  assert.equal(questionError(draft), 'Các lựa chọn không được trùng nhau');
  assert.deepEqual(toQuestionsBody([{ ...draft, optionsText: `${NFD}\nM` }])[0].options, [NFC, 'M']);
});

test('the English label goes when the Vietnamese one changes and returns when it is typed back', () => {
  const [size] = toQuestionDrafts(stored);
  assert.equal(size.labelEn, 'Shirt size');
  const changed = withLabel(size, 'Cỡ áo');
  assert.equal(changed.labelEn, undefined);
  assert.equal('labelEn' in toQuestionsBody([changed])[0], false);
  assert.equal(withLabel(changed, 'Size áo').labelEn, 'Shirt size');
  assert.equal(withLabel(newQuestionDraft(), 'Mới').labelEn, undefined);
});

test('new rows get unique client keys that are never sent; loaded rows keep their id', () => {
  const [a, b] = [newQuestionDraft(), newQuestionDraft()];
  assert.notEqual(a.key, b.key);
  assert.equal('key' in toQuestionsBody([a])[0], false);
  assert.deepEqual(toQuestionDrafts(stored).map((row) => row.id), ['abcd1234', 'efgh5678']);
});

test('questions travel only when they differ from the loaded list', () => {
  const loaded = toQuestionDrafts(stored);
  assert.equal(questionsChanged(toQuestionDrafts(stored), loaded), false);
  assert.equal(questionsChanged(undefined, loaded), false, 'a field that was never mounted sends nothing');
  assert.equal(questionsChanged([...loaded, { ...newQuestionDraft(), label: 'Mới' }], loaded), true);
  assert.equal(questionsChanged([loaded[1], loaded[0]], loaded), true, 'reordering is a change');
  assert.equal(questionsChanged([], undefined), false, 'a new event with no questions sends none');
  assert.equal(questionsChanged([{ ...newQuestionDraft(), label: 'Mới' }], undefined), true);
});

test('question errors are listed in question order, whatever order the API gave', () => {
  assert.deepEqual(splitQuestionErrors({ 'registrationQuestions.2.label': 'c', 'registrationQuestions.0.options': 'a', 'registrationQuestions.10.label': 'k', 'registrationQuestions.1': 'b', registrationQuestions: 'all' }).questions, [
    'all',
    'Câu hỏi 1: a',
    'Câu hỏi 2: b',
    'Câu hỏi 3: c',
    'Câu hỏi 11: k',
  ]);
  assert.deepEqual(splitQuestionErrors({ registrationQuestionsX: 'no', 'registrationQuestions.a': 'no' }).questions, [], 'only the exact key and numbered children belong to the list');
});

test('API errors under registrationQuestions.<n> become one list on the field', () => {
  assert.deepEqual(splitQuestionErrors({ name: 'x', 'registrationQuestions.1.label': 'Quá dài' }), { rest: [['name', 'x']], questions: ['Câu hỏi 2: Quá dài'] });
  assert.deepEqual(toFieldErrors({ 'registrationQuestions.0.options': 'a', registrationQuestions: 'b', slug: 'c' }), [
    { name: 'slug', errors: ['c'] },
    { name: 'registrationQuestions', errors: ['b', 'Câu hỏi 1: a'] },
  ]);
});

test('an unsafe label or option uses the project wording', () => {
  assert.equal(questionError({ ...newQuestionDraft(), label: 'a\u0007b' }), 'Chứa ký tự không hợp lệ');
  assert.equal(questionError({ ...newQuestionDraft(), label: '  ' }), 'Nhập nội dung câu hỏi');
});
