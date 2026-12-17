/** POST /pronunciation/assessments on mobile (api.md A.17, M7.2 Pha 1c). */
import { ContractError, isConsentRequired } from '../api/client';
import { parsePronunciationAssessment } from '../api/pronunciation-contract';
import { ApiError, createAuthSession, REFRESH_STORAGE_KEY } from '../auth/session';
import { assessPronunciation } from '../pronunciation/pronunciation-api';
import { media } from '../../test-support/fake-media';
import { withPhoneFormData, wire } from '../../test-support/phone-form-data';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);

const TAKE = 'file:///data/cache/Audio/recording-1.m4a';
const meta = { requestId: 'r', timestamp: '2026-12-17T00:00:00.000Z' };
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status });
const syllable = { hanzi: '你', pinyin: 'nǐ', expectedTone: 2, acceptedTones: [3, 2], heardTone: 3, verdict: 'close', initialFinal: 'not_scored' };
const assessment = { wordId: 12, experimental: true, syllables: [syllable] };
const ok = (data: unknown) => reply(200, { success: true, data, meta });
const fail = (status: number, code: string) => reply(status, { success: false, error: { code, message: 'x' }, meta });

const MULTIPART = [
  '--B\r\ncontent-disposition: form-data; name="wordId"\r\n\r\n12\r\n',
  '--B\r\ncontent-disposition: form-data; name="audio"; filename="take.m4a"\r\ncontent-type: audio/mp4\r\n\r\nTAKE\r\n',
  '--B--\r\n',
].join('');

withPhoneFormData();
beforeEach(() => {
  media.reset();
  media.files.add(TAKE);
});

describe('the contract', () => {
  const body = (data: unknown) => ({ success: true, data, meta });
  it('reads an assessment, with a tone that could not be told', () => {
    const unknown = { ...syllable, heardTone: null, verdict: 'uncertain' };
    expect(parsePronunciationAssessment(body({ ...assessment, syllables: [syllable, unknown] }))).toEqual({ ...assessment, syllables: [syllable, unknown] });
  });

  it.each([
    ['a verdict it does not know', { ...syllable, verdict: 'perfect' }],
    ['no verdict', { ...syllable, verdict: undefined }],
    ['a scored initial', { ...syllable, initialFinal: 'correct' }],
  ])('refuses %s', (_name, broken) => {
    expect(() => parsePronunciationAssessment(body({ ...assessment, syllables: [broken] }))).toThrow();
  });
});

describe('sending a take', () => {
  it('posts exactly the word and the file, and leaves the Content-Type to the form', async () => {
    const request = jest.fn(async (path: string, init?: RequestInit) => (path && init ? ok(assessment) : fail(400, 'X')));
    await expect(assessPronunciation({ request }, 12, TAKE)).resolves.toEqual(assessment);
    const [path, init] = request.mock.calls[0] ?? [];
    expect([path, init?.method, init?.headers]).toEqual(['/pronunciation/assessments', 'POST', undefined]);
    expect(await wire(init?.body)).toBe(MULTIPART);
  });

  it('is sent whole again after a 401 and a refresh', async () => {
    // The refused answer is never read: its 15 s clock must not outlive the test.
    jest.useFakeTimers();
    const bodies: string[] = [];
    const types: (string | null)[] = [];
    const session = createAuthSession({
      baseUrl: 'https://api.test',
      storage: { getItem: async (key) => (key === REFRESH_STORAGE_KEY ? JSON.stringify({ refreshToken: 'R'.repeat(43) }) : null), setItem: async () => undefined, deleteItem: async () => undefined },
      fetchFn: async (url, init) => {
        if (url.endsWith('/auth/refresh')) {
          const access = `a.${btoa(JSON.stringify({ exp: 4_000_000_000 }))}.s`;
          return ok({ user: { id: 1, email: 'a@b.vn', role: 'user', name: null }, accessToken: access, refreshToken: 'N'.repeat(43), refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z' });
        }
        bodies.push(await wire(init?.body));
        types.push(new Headers(init?.headers).get('content-type'));
        return bodies.length === 1 ? fail(401, 'UNAUTHORIZED') : ok(assessment);
      },
    });
    await expect(assessPronunciation(session, 12, TAKE)).resolves.toEqual(assessment);
    expect(bodies).toEqual([MULTIPART, MULTIPART]);
    expect(types).toEqual([null, null]);
    jest.useRealTimers();
  });

  it('fails as every other request does, and never as a missing legal consent', async () => {
    const failure = await assessPronunciation({ request: async () => fail(403, 'PRONUNCIATION_CONSENT_REQUIRED') }, 12, TAKE).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 403, code: 'PRONUNCIATION_CONSENT_REQUIRED' });
    expect(isConsentRequired(failure)).toBe(false);
    await expect(assessPronunciation({ request: async () => ok({ ...assessment, syllables: 'x' }) }, 12, TAKE)).rejects.toBeInstanceOf(ContractError);
  });

  it('why the part carries its own bytes: expo/fetch refuses a bare { uri } part', async () => {
    const form: { append(name: string, value: object): void } = new FormData();
    form.append('audio', { uri: TAKE, name: 'take.m4a', type: 'audio/mp4' });
    await expect(wire(form)).rejects.toThrow('Unsupported FormDataPart implementation');
  });
});
