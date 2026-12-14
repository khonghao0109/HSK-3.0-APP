/**
 * P0 product metrics (M2.8, Q75, Q76, Q77) from first-party tables only:
 * `User`, `LearningPlan`, `LearningEvent`. Aggregate counts,
 * never a row, id or email. Definitions: docs/analytics/P0_PRODUCT_METRICS.md.
 *
 *   npm run analytics:p0 -- --from 2026-10-01T00:00:00Z --to 2026-11-01T00:00:00Z [--as-of …]
 */
import { PrismaClient } from '@prisma/client';

import {
  MetricsRange,
  P0ProductMetrics,
  p0ProductMetricsInTx,
} from '../../src/modules/admin-dashboard/p0-product-metrics';
import { PrismaService } from '../../src/prisma/prisma.service';

export type { MetricsRange };

export async function p0ProductMetrics(
  prisma: PrismaClient,
  range: MetricsRange,
): Promise<P0ProductMetrics> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return p0ProductMetricsInTx(tx, range);
  });
}

// ISO 8601 with Z or an explicit offset: a bare local time would depend on
// the machine's time zone.
const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/u;

function readInstant(argv: string[], name: string): Date | null | undefined {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1] ?? '';
  if (!ISO_INSTANT.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseRange(argv: string[], now: Date): MetricsRange | string {
  const from = readInstant(argv, 'from');
  const to = readInstant(argv, 'to');
  const asOf = readInstant(argv, 'as-of');
  if (!from || !to || asOf === null) {
    return '--from and --to are required; --from, --to and --as-of must be ISO 8601 with Z or an offset';
  }
  const range = { from, to, asOf: asOf ?? now };
  if (!(range.from < range.to && range.to <= range.asOf)) {
    return 'expected --from < --to <= --as-of';
  }
  return range;
}

export async function main(
  argv: string[],
  createClient: () => PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  const range = parseRange(argv, now);
  if (typeof range === 'string') {
    process.stderr.write(`analytics:p0: ${range}\n`);
    return 2;
  }
  const prisma = createClient();
  try {
    const metrics = await p0ProductMetrics(prisma, range);
    process.stdout.write(
      `${JSON.stringify(
        {
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          asOf: range.asOf.toISOString(),
          ...metrics,
        },
        null,
        2,
      )}\n`,
    );
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main(process.argv.slice(2), () => new PrismaService())
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      process.stderr.write(
        `analytics:p0: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
