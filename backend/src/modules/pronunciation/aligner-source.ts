import { Injectable } from '@nestjs/common';
import { HanziAligner } from './aligner';

/** Where backend/Dockerfile puts the model. */
const MODEL_DIR = '/opt/hanlo/models/zh-aishell3-pinyin';

/** The alignment model, loaded by the first clip and shared; a failed load is tried again by the next one. */
@Injectable()
export class AlignerSource {
  private loading?: Promise<HanziAligner>;

  get(): Promise<Pick<HanziAligner, 'align'>> {
    this.loading ??= HanziAligner.load(
      process.env.PRONUNCIATION_MODEL_DIR ?? MODEL_DIR,
    ).catch((error: unknown) => {
      this.loading = undefined;
      throw error;
    });
    return this.loading;
  }
}
