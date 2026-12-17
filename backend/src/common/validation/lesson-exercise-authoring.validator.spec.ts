import {
  LESSON_EXERCISE_AUTHORING_LIMITS,
  LessonExerciseAuthoringValidationError,
  lessonExerciseTextMatchKey,
  normalizeLessonExerciseIdentifier,
  normalizeLessonExerciseText,
  isLessonExerciseTypePublishable,
  validateLessonExerciseAuthoring,
} from './lesson-exercise-authoring.validator';

describe('LessonExercise authoring validator', () => {
  const mcq = {
    type: 'mcq' as const,
    prompt: 'Choose the greeting.',
    content: {
      options: [
        { id: 'opt-a', text: '你好' },
        { id: 'opt-b', text: '再见' },
      ],
    },
    answer: { optionId: 'opt-a' },
    explanation: 'The first option is the greeting.',
  };

  const listeningChoice = {
    type: 'listening_choice' as const,
    prompt: 'Choose what you hear.',
    content: {
      options: [
        { id: 'heard-a', text: '你好' },
        { id: 'heard-b', text: '谢谢' },
      ],
    },
    answer: { optionId: 'heard-b' },
    mediaId: 42,
  };

  const fillBlank = {
    type: 'fill_blank' as const,
    prompt: 'Complete: 我___汉语。',
    content: {},
    answer: {
      acceptedTexts: ['学习', '在 学习'],
      caseSensitive: false,
    },
  };

  const arrangeSentence = {
    type: 'arrange_sentence' as const,
    prompt: 'Arrange the sentence.',
    content: {
      tokens: [
        { id: 'token-1', text: '我' },
        { id: 'token-2', text: '学习' },
        { id: 'token-3', text: '汉语' },
      ],
    },
    answer: { tokenIds: ['token-1', 'token-2', 'token-3'] },
  };

  it.each([
    ['mcq', mcq],
    ['listening_choice', listeningChoice],
    ['fill_blank', fillBlank],
    ['arrange_sentence', arrangeSentence],
  ] as const)(
    'accepts and canonicalizes publishable %s authoring',
    (_type, input) => {
      expect(validateLessonExerciseAuthoring(input, 'publish')).toMatchObject(
        input,
      );
    },
  );

  it('drafts speaking_repeat without audio but needs it to publish (Q531)', () => {
    const speakingDraft = {
      type: 'speaking_repeat' as const,
      prompt: 'Repeat: 你好。',
      content: {},
      answer: {},
    };

    expect(validateLessonExerciseAuthoring(speakingDraft, 'draft')).toEqual(
      speakingDraft,
    );
    expectValidationError(speakingDraft, 'publish', {
      code: 'media_required',
      path: 'mediaId',
    });
    const withAudio = { ...speakingDraft, mediaId: 7 };
    expect(validateLessonExerciseAuthoring(withAudio, 'publish')).toEqual(
      withAudio,
    );
    expectValidationError(
      { ...withAudio, content: { text: '你好' } },
      'publish',
      { code: 'unknown_field', path: 'content.$unknown' },
    );
  });

  it('normalizes persisted human text with NFC and identifiers with NFKC', () => {
    expect(normalizeLessonExerciseText('ＡＢＣ？')).toBe('ＡＢＣ？');
    expect(normalizeLessonExerciseText('Vie\u0302\u0323t')).toBe('Việt');
    expect(normalizeLessonExerciseIdentifier('ｏｐｔ-a')).toBe('opt-a');

    const canonical = validateLessonExerciseAuthoring(
      {
        type: 'mcq',
        prompt: 'Ｃｈｏｏｓｅ',
        content: {
          options: [
            { id: 'ｏｐｔ-a', text: 'ＡＢＣ' },
            { id: 'opt-b', text: '你好' },
          ],
        },
        answer: { optionId: 'ｏｐｔ-a' },
      },
      'publish',
    );

    expect(canonical).toMatchObject({
      prompt: 'Ｃｈｏｏｓｅ',
      content: {
        options: [
          { id: 'opt-a', text: 'ＡＢＣ' },
          { id: 'opt-b', text: '你好' },
        ],
      },
      answer: { optionId: 'opt-a' },
    });
  });

  describe('CJK full-width punctuation (ADR-002 §1)', () => {
    // U+FF1F ？ U+FF01 ！ U+FF0C ， U+FF1A ： U+FF1B ； U+FF08/U+FF09 （） and
    // U+3001 、 U+3002 。 U+300A/U+300B 《》 U+300C/U+300D 「」.
    const punctuated =
      '他___什么名字？ 好！ 你，我：他；（她）、。《书》「对」';

    it.each(['draft', 'publish'] as const)(
      'keeps prompt, option, explanation text byte-identical in %s mode',
      (mode) => {
        const canonical = validateLessonExerciseAuthoring(
          {
            type: 'mcq',
            prompt: `  ${punctuated}  `,
            content: {
              options: [
                { id: 'opt-a', text: '叫？' },
                { id: 'opt-b', text: '在！' },
              ],
            },
            answer: { optionId: 'opt-a' },
            explanation: `说明：${punctuated}`,
          },
          mode,
        );

        expect(canonical.prompt).toBe(punctuated);
        expect(canonical.content).toEqual({
          options: [
            { id: 'opt-a', text: '叫？' },
            { id: 'opt-b', text: '在！' },
          ],
        });
        expect(canonical.explanation).toBe(`说明：${punctuated}`);
      },
    );

    it('keeps fill_blank accepted texts, arrange tokens and speaking text', () => {
      expect(
        validateLessonExerciseAuthoring(
          {
            type: 'fill_blank',
            prompt: '你___什么名字？（gõ chữ Hán hoặc pinyin）',
            content: {},
            answer: { acceptedTexts: ['叫？', 'jiào'] },
          },
          'publish',
        ),
      ).toMatchObject({
        prompt: '你___什么名字？（gõ chữ Hán hoặc pinyin）',
        answer: { acceptedTexts: ['叫？', 'jiào'] },
      });

      expect(
        validateLessonExerciseAuthoring(
          {
            type: 'arrange_sentence',
            prompt: '排列：',
            content: {
              tokens: [
                { id: 'tok-1', text: '你好' },
                { id: 'tok-2', text: '！' },
              ],
            },
            answer: { tokenIds: ['tok-1', 'tok-2'] },
          },
          'publish',
        ).content,
      ).toEqual({
        tokens: [
          { id: 'tok-1', text: '你好' },
          { id: 'tok-2', text: '！' },
        ],
      });

      expect(
        validateLessonExerciseAuthoring(
          {
            type: 'speaking_repeat',
            prompt: '跟读：',
            content: { referenceText: '你好！' },
            answer: {},
          },
          'draft',
        ).content,
      ).toEqual({ referenceText: '你好！' });
    });

    it('is idempotent on content already stored with the old NFKC rule', () => {
      const legacy = validateLessonExerciseAuthoring(
        { ...mcq, prompt: '他___什么名字?' },
        'publish',
      );
      expect(validateLessonExerciseAuthoring(legacy, 'publish')).toEqual(
        legacy,
      );
      expect(legacy.prompt).toBe('他___什么名字?');
    });
  });

  it('builds fill_blank match keys with NFKC so ASCII and full-width forms compare equal', () => {
    expect(lessonExerciseTextMatchKey('  叫？ ', false)).toBe(
      lessonExerciseTextMatchKey('叫?', false),
    );
    expect(lessonExerciseTextMatchKey('（你好）！', false)).toBe('(你好)!');
    expect(lessonExerciseTextMatchKey('ＡＢＣ\u3000你好', false)).toBe(
      'abc 你好',
    );
    expect(lessonExerciseTextMatchKey('ＡＢＣ', true)).toBe('ABC');
  });

  it.each([
    ['score', 100],
    ['isCorrect', true],
    ['version', 99],
    ['createdById', 1],
    ['status', 'published'],
  ])('rejects server/client-controlled top-level key %s', (key, value) => {
    expectValidationError({ ...mcq, [key]: value }, 'draft', {
      code: 'unknown_field',
      path: '$.$unknown',
    });
  });

  it('enforces exact nested object keys', () => {
    expectValidationError(
      {
        ...mcq,
        content: { ...mcq.content, debug: true },
      },
      'draft',
      { code: 'unknown_field', path: 'content.$unknown' },
    );
    expectValidationError(
      {
        ...mcq,
        content: {
          options: [
            { ...mcq.content.options[0], correct: true },
            mcq.content.options[1],
          ],
        },
      },
      'draft',
      { code: 'unknown_field', path: 'content.options[0].$unknown' },
    );
    expectValidationError(
      { ...mcq, answer: { ...mcq.answer, score: 100 } },
      'draft',
      { code: 'unknown_field', path: 'answer.$unknown' },
    );
  });

  it('never reflects an attacker-controlled unknown property name', () => {
    const secretKey = 'AUTHORITATIVEANSWERSECRET';
    const error = captureValidationError(
      { ...mcq, [secretKey]: true },
      'draft',
    );

    expect(error).toMatchObject({
      code: 'unknown_field',
      path: '$.$unknown',
    });
    expect(String(error)).not.toContain(secretKey);
  });

  it.each(['opt a', ' opt-a', 'opt-a ', 'opt\ta'])(
    'rejects an ambiguous stable option id %p',
    (id) => {
      expectValidationError(
        {
          ...mcq,
          content: {
            options: [{ id, text: '你好' }, mcq.content.options[1]],
          },
          answer: { optionId: id },
        },
        'draft',
        { code: 'invalid_stable_id', path: 'content.options[0].id' },
      );
    },
  );

  it('rejects duplicate option ids, including duplicates created by NFKC', () => {
    expectValidationError(
      {
        ...mcq,
        content: {
          options: [
            { id: 'ｏｐｔ-a', text: '你好' },
            { id: 'opt-a', text: '再见' },
          ],
        },
      },
      'draft',
      { code: 'duplicate_stable_id', path: 'content.options[1].id' },
    );
  });

  it('requires the authoritative option to exist in the authored option set', () => {
    expectValidationError(
      { ...mcq, answer: { optionId: 'missing-option' } },
      'draft',
      { code: 'authoritative_option_not_found', path: 'answer.optionId' },
    );
  });

  it.each([
    ['missing', ['token-1', 'token-2']],
    ['duplicate', ['token-1', 'token-2', 'token-2']],
    ['extra', ['token-1', 'token-2', 'token-3', 'token-4']],
  ])(
    'rejects an arrange_sentence authoritative token set that is %s',
    (_case, tokenIds) => {
      expectValidationError(
        { ...arrangeSentence, answer: { tokenIds } },
        'draft',
        { code: 'invalid_token_set', path: 'answer.tokenIds' },
      );
    },
  );

  it('allows authoritative arrange order to differ while requiring the exact token set', () => {
    const canonical = validateLessonExerciseAuthoring(
      {
        ...arrangeSentence,
        answer: { tokenIds: ['token-3', 'token-1', 'token-2'] },
      },
      'publish',
    );

    expect(canonical.answer).toEqual({
      tokenIds: ['token-3', 'token-1', 'token-2'],
    });
  });

  it('requires at least one non-empty fill_blank accepted text', () => {
    expectValidationError(
      { ...fillBlank, answer: { acceptedTexts: [] } },
      'draft',
      { code: 'accepted_texts_required', path: 'answer.acceptedTexts' },
    );
    expectValidationError(
      { ...fillBlank, answer: { acceptedTexts: ['   '] } },
      'draft',
      { code: 'non_empty_string_required', path: 'answer.acceptedTexts[0]' },
    );
  });

  it('requires listening_choice media at publish and forbids media on other types', () => {
    const withoutMedia = {
      type: listeningChoice.type,
      prompt: listeningChoice.prompt,
      content: listeningChoice.content,
      answer: listeningChoice.answer,
    };
    expectValidationError(withoutMedia, 'publish', {
      code: 'media_required',
      path: 'mediaId',
    });
    expectValidationError({ ...mcq, mediaId: 42 }, 'draft', {
      code: 'media_not_allowed',
      path: 'mediaId',
    });
    expectValidationError(
      { ...listeningChoice, mediaId: 2_147_483_648 },
      'draft',
      {
        code: 'positive_safe_integer_required',
        path: 'mediaId',
      },
    );
  });

  it('rejects strings, arrays, JSON size and nesting beyond explicit bounds', () => {
    expectValidationError(
      {
        ...mcq,
        prompt: 'x'.repeat(
          LESSON_EXERCISE_AUTHORING_LIMITS.maxStringLength + 1,
        ),
      },
      'draft',
      { code: 'string_too_long', path: 'prompt' },
    );

    expectValidationError(
      {
        ...mcq,
        content: {
          options: Array.from(
            {
              length: LESSON_EXERCISE_AUTHORING_LIMITS.maxArrayLength + 1,
            },
            (_value, index) => ({ id: `option-${index}`, text: 'x' }),
          ),
        },
      },
      'draft',
      { code: 'array_too_large', path: 'content.options' },
    );

    const perOptionTextLength = Math.floor(
      LESSON_EXERCISE_AUTHORING_LIMITS.maxJsonBytes / 20,
    );
    expectValidationError(
      {
        ...mcq,
        content: {
          options: Array.from({ length: 20 }, (_value, index) => ({
            id: `option-${index}`,
            text: 'x'.repeat(perOptionTextLength),
          })),
        },
      },
      'draft',
      { code: 'payload_too_large', path: '$' },
    );

    expectValidationError(
      {
        ...mcq,
        content: {
          ...mcq.content,
          nested: deeplyNested(LESSON_EXERCISE_AUTHORING_LIMITS.maxDepth + 1),
        },
      },
      'draft',
      { code: 'max_depth_exceeded', path: '$' },
    );
  });

  it('returns only a safe code/path and never attaches or prints the raw answer', () => {
    const secret = 'AUTHORITATIVE-ANSWER-MUST-NOT-LEAK';
    const error = captureValidationError(
      {
        ...mcq,
        answer: { optionId: 'opt-a', internal: secret },
      },
      'draft',
    );

    expect(error).toMatchObject({
      code: 'unknown_field',
      path: 'answer.$unknown',
    });
    expect(error.path).toMatch(/^[A-Za-z0-9.$[\]]+$/);
    expect(error.message).not.toContain(secret);
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(Object.keys(error)).not.toEqual(
      expect.arrayContaining(['input', 'payload', 'answer', 'value']),
    );
  });

  describe('matching (Pha E)', () => {
    const matching = {
      type: 'matching' as const,
      prompt: 'Chọn cặp tương ứng',
      content: {
        pairs: [
          { id: 'p1', left: '家', leftReading: 'jiā', right: 'nhà; gia đình' },
          { id: 'p2', left: '爸爸', leftReading: 'bàba', right: 'bố' },
          { id: 'p3', left: '妈妈', right: 'mẹ' },
        ],
      },
      answer: {},
    };
    const pairs = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `p${index + 1}`,
        left: `左${index + 1}`,
        right: `phải ${index + 1}`,
      }));

    it('accepts 3 to 5 pairs at draft and publish and keeps the authored order', () => {
      for (const mode of ['draft', 'publish'] as const) {
        expect(validateLessonExerciseAuthoring(matching, mode)).toEqual(
          matching,
        );
        expect(
          validateLessonExerciseAuthoring(
            { ...matching, content: { pairs: pairs(5) } },
            mode,
          ).content,
        ).toEqual({ pairs: pairs(5) });
      }
    });

    it.each([2, 6])('rejects %i pairs with invalid_pair_count', (count) => {
      expectValidationError(
        { ...matching, content: { pairs: pairs(count) } },
        'draft',
        { code: 'invalid_pair_count', path: 'content.pairs' },
      );
    });

    it('rejects a left or right text repeated in another pair, ignoring case and width', () => {
      const repeatedLeft = pairs(3);
      repeatedLeft[2] = { ...repeatedLeft[2], left: ' 左１ ' };
      expectValidationError(
        { ...matching, content: { pairs: repeatedLeft } },
        'draft',
        { code: 'duplicate_pair_text', path: 'content.pairs[2].left' },
      );
      const repeatedRight = pairs(3);
      repeatedRight[1] = { ...repeatedRight[1], right: 'PHẢI 1' };
      expectValidationError(
        { ...matching, content: { pairs: repeatedRight } },
        'publish',
        { code: 'duplicate_pair_text', path: 'content.pairs[1].right' },
      );
    });

    it('limits left to 32 and right to 80 characters', () => {
      const long = pairs(3);
      long[0] = { ...long[0], left: '字'.repeat(32), right: 'a'.repeat(80) };
      expect(() =>
        validateLessonExerciseAuthoring(
          { ...matching, content: { pairs: long } },
          'publish',
        ),
      ).not.toThrow();
      expectValidationError(
        {
          ...matching,
          content: {
            pairs: [{ ...long[0], left: '字'.repeat(33) }, ...long.slice(1)],
          },
        },
        'draft',
        { code: 'string_too_long', path: 'content.pairs[0].left' },
      );
      expectValidationError(
        {
          ...matching,
          content: {
            pairs: [{ ...long[0], right: 'a'.repeat(81) }, ...long.slice(1)],
          },
        },
        'draft',
        { code: 'string_too_long', path: 'content.pairs[0].right' },
      );
    });

    it('requires stable unique pair ids, exact keys and an empty answer', () => {
      const duplicateId = pairs(3);
      duplicateId[1] = { ...duplicateId[1], id: 'p1' };
      expectValidationError(
        { ...matching, content: { pairs: duplicateId } },
        'draft',
        { code: 'duplicate_stable_id', path: 'content.pairs[1].id' },
      );
      expectValidationError(
        {
          ...matching,
          content: {
            pairs: [{ ...pairs(1)[0], extra: 1 }, ...pairs(3).slice(1)],
          },
        },
        'draft',
        { code: 'unknown_field', path: 'content.pairs[0].$unknown' },
      );
      expectValidationError({ ...matching, answer: { pairs: [] } }, 'draft', {
        code: 'unknown_field',
        path: 'answer.$unknown',
      });
      expectValidationError(
        {
          ...matching,
          content: { pairs: [{ id: 'p1', left: '家' }, ...pairs(3).slice(1)] },
        },
        'draft',
        { code: 'string_required', path: 'content.pairs[0].right' },
      );
    });
  });
});

describe('dictation (M3.7, Q455)', () => {
  const dictation = {
    type: 'dictation' as const,
    prompt: 'Nghe và chép lại câu bạn nghe được.',
    content: { inputMode: 'hanzi' },
    answer: { acceptedTexts: ['我想买这件衣服。'] },
    mediaId: 42,
  };
  const pinyinMode = {
    ...dictation,
    content: { inputMode: 'pinyin' },
    answer: { acceptedTexts: ['你好'], pinyin: 'nǐ hǎo' },
  };

  it.each(['draft', 'publish'] as const)('accepts both modes in %s', (mode) => {
    expect(validateLessonExerciseAuthoring(dictation, mode)).toEqual(dictation);
    expect(validateLessonExerciseAuthoring(pinyinMode, mode)).toEqual(
      pinyinMode,
    );
  });

  it('is publishable', () => {
    expect(isLessonExerciseTypePublishable('dictation')).toBe(true);
  });

  it('requires audio to publish but not to save a draft', () => {
    const noMedia = {
      type: dictation.type,
      prompt: dictation.prompt,
      content: dictation.content,
      answer: dictation.answer,
    };
    expect(validateLessonExerciseAuthoring(noMedia, 'draft')).toEqual(noMedia);
    expectValidationError(noMedia, 'publish', {
      code: 'media_required',
      path: 'mediaId',
    });
  });

  it('rejects an empty or missing answer', () => {
    expectValidationError(
      { ...dictation, answer: { acceptedTexts: [] } },
      'draft',
      {
        code: 'accepted_texts_required',
        path: 'answer.acceptedTexts',
      },
    );
    expectValidationError({ ...dictation, answer: {} }, 'draft', {
      code: 'accepted_texts_required',
      path: 'answer.acceptedTexts',
    });
    expectValidationError(
      { ...dictation, answer: { acceptedTexts: ['   '] } },
      'draft',
      { code: 'non_empty_string_required', path: 'answer.acceptedTexts[0]' },
    );
  });

  it('requires hanzi in every accepted text', () => {
    expectValidationError(
      { ...dictation, answer: { acceptedTexts: ['wo xiang mai'] } },
      'draft',
      { code: 'hanzi_required', path: 'answer.acceptedTexts[0]' },
    );
  });

  it('requires a known input mode and nothing else in content', () => {
    expectValidationError({ ...dictation, content: {} }, 'draft', {
      code: 'dictation_input_mode_required',
      path: 'content.inputMode',
    });
    expectValidationError(
      { ...dictation, content: { inputMode: 'hanzi', transcript: '我' } },
      'draft',
      { code: 'unknown_field', path: 'content.$unknown' },
    );
  });

  it('requires parseable pinyin, one syllable per hanzi, in pinyin mode', () => {
    expectValidationError(
      { ...pinyinMode, answer: { acceptedTexts: ['你好'] } },
      'draft',
      { code: 'dictation_pinyin_required', path: 'answer.pinyin' },
    );
    for (const pinyin of ['nǐ', 'fāngàn', '你好']) {
      expectValidationError(
        { ...pinyinMode, answer: { acceptedTexts: ['你好'], pinyin } },
        'draft',
        { code: 'dictation_pinyin_invalid', path: 'answer.pinyin' },
      );
    }
  });

  it('accepts optional pinyin in hanzi mode only if it parses', () => {
    const withPinyin = {
      ...dictation,
      answer: { acceptedTexts: ['你好'], pinyin: 'ni3 hao3' },
    };
    expect(validateLessonExerciseAuthoring(withPinyin, 'draft')).toEqual(
      withPinyin,
    );
    expectValidationError(
      { ...dictation, answer: { acceptedTexts: ['你好'], pinyin: 'ni3' } },
      'draft',
      { code: 'dictation_pinyin_invalid', path: 'answer.pinyin' },
    );
  });

  it.each([
    ['哪儿', 'nǎr'],
    ['一点儿', 'yìdiǎnr'],
    ['一会儿', 'yíhuìr'],
    ['这儿', 'zhè er'],
    ['嗯', 'ńg'],
  ])('accepts erhua and toned-nasal pinyin: %s %s (G1)', (hanzi, pinyin) => {
    const value = {
      ...pinyinMode,
      answer: { acceptedTexts: [hanzi], pinyin },
    };
    expect(validateLessonExerciseAuthoring(value, 'publish')).toEqual(value);
  });

  it('rejects an answer the learner cannot type within 512 characters (G9)', () => {
    const fits = '我'.repeat(512);
    expect(
      validateLessonExerciseAuthoring(
        { ...dictation, answer: { acceptedTexts: [fits] } },
        'draft',
      ),
    ).toEqual({ ...dictation, answer: { acceptedTexts: [fits] } });
    expectValidationError(
      { ...dictation, answer: { acceptedTexts: ['好', `${fits}我`] } },
      'draft',
      { code: 'dictation_answer_too_long', path: 'answer.acceptedTexts[1]' },
    );
    // 102 × "ni3" + 101 spaces = 407 typed characters: fits.
    const ok = { acceptedTexts: ['你'.repeat(102)], pinyin: 'nǐ'.repeat(102) };
    expect(
      validateLessonExerciseAuthoring({ ...pinyinMode, answer: ok }, 'draft'),
    ).toEqual({ ...pinyinMode, answer: ok });
    // 129 × "ni3" + 128 spaces = 515 typed characters, though 258 as written.
    const long = {
      acceptedTexts: ['你'.repeat(129)],
      pinyin: 'nǐ'.repeat(129),
    };
    expectValidationError({ ...pinyinMode, answer: long }, 'draft', {
      code: 'dictation_answer_too_long',
      path: 'answer.pinyin',
    });
  });

  it('still rejects media on other types', () => {
    expectValidationError(
      {
        type: 'mcq',
        prompt: 'P',
        content: {
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
        },
        answer: { optionId: 'a' },
        mediaId: 42,
      },
      'draft',
      { code: 'media_not_allowed', path: 'mediaId' },
    );
  });
});

function expectValidationError(
  input: Parameters<typeof validateLessonExerciseAuthoring>[0],
  mode: Parameters<typeof validateLessonExerciseAuthoring>[1],
  expected: { code: string; path: string },
): void {
  expect(captureValidationError(input, mode)).toMatchObject(expected);
}

function captureValidationError(
  input: Parameters<typeof validateLessonExerciseAuthoring>[0],
  mode: Parameters<typeof validateLessonExerciseAuthoring>[1],
): LessonExerciseAuthoringValidationError {
  try {
    validateLessonExerciseAuthoring(input, mode);
  } catch (error) {
    expect(error).toBeInstanceOf(LessonExerciseAuthoringValidationError);
    return error as LessonExerciseAuthoringValidationError;
  }
  throw new Error('Expected LessonExercise authoring validation to fail.');
}

function deeplyNested(depth: number): unknown {
  let value: unknown = 'leaf';
  for (let index = 0; index < depth; index += 1) {
    value = { child: value };
  }
  return value;
}
