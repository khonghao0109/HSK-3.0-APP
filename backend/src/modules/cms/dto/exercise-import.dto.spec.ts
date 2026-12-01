import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { PreviewExerciseImportDto } from './exercise-import.dto';

const batch = (rows: number) =>
  plainToInstance(PreviewExerciseImportDto, {
    dataSourceId: 1,
    fileName: 'exercise-import.json',
    rows: Array.from({ length: rows }, () => ({})),
  });

describe('PreviewExerciseImportDto', () => {
  it('accepts a batch of 150 rows (PO 30/11/2026)', () => {
    expect(
      validateSync(batch(150)).filter(
        (error) =>
          error.property === 'rows' &&
          'arrayMaxSize' in (error.constraints ?? {}),
      ),
    ).toEqual([]);
  });

  it('rejects a V1 batch above the tested all-or-nothing limit', () => {
    const dto = batch(151);

    expect(validateSync(dto)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          property: 'rows',
          constraints: expect.objectContaining({
            arrayMaxSize: expect.any(String),
          }),
        }),
      ]),
    );
  });
});
