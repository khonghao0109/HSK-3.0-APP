/** The part of sherpa-onnx-node 2.0.4 used here; the package ships no types. */
declare module 'sherpa-onnx-node' {
  export type Interval = { start: number; end: number; text: string };
  export type Tier = { name: string; intervals: Interval[] };
  export class OfflineStream {
    acceptWaveform(wave: { samples: Float32Array; sampleRate: number }): void;
  }
  export class ForcedAligner {
    static createAsync(config: {
      modelDir: string;
      lexicon: string;
    }): Promise<ForcedAligner>;
    createStream(): OfflineStream;
    computeAsync(
      stream: OfflineStream,
      text: string,
    ): Promise<{ tiers: Tier[] }>;
  }
  /** CommonJS: `import()` gives the exports as `default`. */
  const sherpa: { ForcedAligner: typeof ForcedAligner };
  export default sherpa;
}
