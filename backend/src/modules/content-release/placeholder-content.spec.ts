import { assertSeedLearningDatabase } from './placeholder-content';

describe('assertSeedLearningDatabase (M1.3)', () => {
  const url = (name: string) => `postgresql://u:p@127.0.0.1:5432/${name}`;

  it.each([
    'hsk_dev',
    'hsk_e2e_test',
    'hsk_gd4_verify',
    'x-e2e',
    'a_hardening?schema=public',
  ])('allows the dev or test database %s', (name) => {
    expect(() =>
      assertSeedLearningDatabase({ DATABASE_URL: url(name) }),
    ).not.toThrow();
  });

  it.each(['hsk_system', 'hsk_production', 'hsk_demo', 'devices', 'latest'])(
    'refuses %s: the seed would publish placeholder lessons there',
    (name) => {
      expect(() =>
        assertSeedLearningDatabase({ DATABASE_URL: url(name) }),
      ).toThrow(/seed:learning/);
    },
  );

  it('refuses a missing or broken URL and NODE_ENV=production', () => {
    expect(() => assertSeedLearningDatabase({})).toThrow();
    expect(() =>
      assertSeedLearningDatabase({ DATABASE_URL: 'not a url' }),
    ).toThrow();
    expect(() =>
      assertSeedLearningDatabase({
        DATABASE_URL: url('hsk_dev'),
        NODE_ENV: 'production',
      }),
    ).toThrow(/production/);
  });
});
