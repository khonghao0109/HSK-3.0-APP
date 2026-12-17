/**
 * The native boundary of the sound features, faked in memory: expo-audio (player and recorder),
 * expo-speech and expo-file-system share one file set, so a test can ask which takes are still on disk.
 * The recorder behaves like the real shared object: a new file per prepare, unusable once released.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

const CACHE = 'file:///data/cache/';
// Expo Go on iOS (measured on the simulator): expo-audio writes to the plain cache folder, while
// expo-file-system's Paths.cache is the project's own folder inside it. On Android both are one.
const appCache = () => (Platform.OS === 'ios' ? `${CACHE}ExponentExperienceData/hsk-mobile/` : CACHE);
const takeUri = (name: string) => `${CACHE}${Platform.OS === 'ios' ? 'ExpoAudio' : 'Audio'}/${name}.m4a`;
type Voice = { identifier: string; name: string; language: string; quality: string };
/** `status` as expo's PermissionResponse: `undetermined` until the system has asked once. */
type Permission = { granted: boolean; canAskAgain: boolean; status?: 'granted' | 'denied' | 'undetermined' };
type SpeakOptions = { rate?: number; voice?: string; language?: string; onError?: (error: Error) => void };

type PlayerStatus = { isLoaded: boolean; playing: boolean; didJustFinish: boolean; error: string | null; currentTime: number; duration: number };
const IDLE: PlayerStatus = { isLoaded: false, playing: false, didJustFinish: false, error: null, currentTime: 0, duration: 0 };
const statusListeners = new Set<(status: PlayerStatus) => void>();
const clipListeners = new Set<(status: PlayerStatus) => void>();
/** `useAudioPlayer` hooks mounted now: the first holds `media.player`, one mounted beside it `media.clip`. */
let mounted = 0;

export const MANDARIN: Voice = { identifier: 'zh-CN-ting', name: 'Ting', language: 'zh-CN', quality: 'Default' };

export const media = {
  files: new Set<string>(),
  /** Every path a `File` or `Directory` was made for, written or not. */
  paths: [] as string[],
  takes: 0,
  voices: [MANDARIN] as Voice[],
  permission: { granted: true, canAskAgain: true } as Permission,
  /** Set to hold a prepare open until the test releases it. */
  prepareGate: null as Promise<void> | null,
  prepareError: false,
  recordError: false,
  /** What the native stop resolves with: nothing on iOS, a status on Android. */
  stopAnswer: undefined as object | undefined,
  /** What the player last reported; a test moves it with `setStatus`. */
  status: IDLE,
  player: {
    muted: false,
    // As native: a new source starts from an unloaded status (and a cleared error), without an event.
    replace: jest.fn((source: unknown) => void [source, (media.status = IDLE)]),
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async (seconds: number) => void seconds),
    setPlaybackRate: jest.fn(),
    addListener: jest.fn((event: 'playbackStatusUpdate', listener: (status: PlayerStatus) => void) => {
      statusListeners.add(listener);
      return { remove: () => void statusListeners.delete(listener) };
    }),
  },
  /** Changes the given fields and sends the whole status to every `playbackStatusUpdate` listener. */
  setStatus(patch: Partial<PlayerStatus>) {
    media.status = { ...media.status, ...patch };
    for (const listener of [...statusListeners]) listener(media.status);
  },
  /**
   * The player of a second `useAudioPlayer` mounted while another one holds `media.player` (the exam
   * room: section file + clip of a question). A tree with one hook never sees it.
   */
  clipStatus: IDLE,
  clip: {
    muted: false,
    replace: jest.fn((source: unknown) => void [source, (media.clipStatus = IDLE)]),
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async (seconds: number) => void seconds),
    setPlaybackRate: jest.fn(),
    addListener: jest.fn((event: 'playbackStatusUpdate', listener: (status: PlayerStatus) => void) => {
      clipListeners.add(listener);
      return { remove: () => void clipListeners.delete(listener) };
    }),
  },
  setClipStatus(patch: Partial<PlayerStatus>) {
    media.clipStatus = { ...media.clipStatus, ...patch };
    for (const listener of [...clipListeners]) listener(media.clipStatus);
  },
  playerOptions: jest.fn(),
  record: jest.fn(),
  recorderStop: jest.fn(),
  askPermission: jest.fn(async (): Promise<Permission> => media.permission),
  /** `getRecordingPermissionsAsync`: what the system holds now, without asking. */
  checkPermission: jest.fn(async (): Promise<Permission> => ({ status: media.permission.granted ? 'granted' : 'denied', ...media.permission })),
  audioMode: jest.fn(async (mode: { allowsRecording?: boolean }) => void mode),
  speak: jest.fn((text: string, options: SpeakOptions) => void [text, options]),
  speechStop: jest.fn(async () => undefined),
  getVoices: jest.fn(async (): Promise<Voice[]> => media.voices),
  reset() {
    media.files.clear();
    media.paths.length = 0;
    media.takes = 0;
    media.voices = [MANDARIN];
    media.permission = { granted: true, canAskAgain: true };
    media.prepareGate = null;
    media.prepareError = false;
    media.recordError = false;
    media.stopAnswer = undefined;
    media.status = IDLE;
    media.clipStatus = IDLE;
    media.player.muted = false;
    media.clip.muted = false;
    mounted = 0;
    jest.clearAllMocks();
  },
};

function makeRecorder() {
  // As native: iOS names a file at construction (nothing is written), Android has no path before prepare.
  let uri = Platform.OS === 'ios' ? takeUri('unprepared') : '';
  let released = false;
  let prepared = false;
  const alive = () => {
    if (released) throw new Error('shared object released');
  };
  return {
    get uri() {
      alive();
      return uri;
    },
    async prepareToRecordAsync() {
      alive();
      // Android refuses to prepare a recorder twice without a stop in between.
      if (prepared) throw new Error('recorder already prepared');
      if (media.prepareGate) await media.prepareGate;
      if (media.prepareError) throw new Error('prepare failed');
      media.takes += 1;
      uri = takeUri(`recording-${media.takes}`);
      media.files.add(uri);
      prepared = true;
    },
    record() {
      alive();
      // As iOS: recording is refused unless the audio mode allows it.
      if (Platform.OS === 'ios' && !media.audioMode.mock.lastCall?.[0].allowsRecording) throw new Error('recording disabled');
      // As Android's MediaRecorder.start(): the recorder stays prepared when it throws.
      if (media.recordError) throw new Error('start failed');
      media.record();
    },
    async stop() {
      alive();
      prepared = false;
      media.recorderStop();
      return media.stopAnswer;
    },
    release() {
      released = true;
    },
  };
}

export const expoAudio = {
  useAudioPlayer: (source: unknown, options: unknown) => {
    media.playerOptions(source, options);
    const [player] = useState(() => ((mounted += 1) === 1 ? media.player : media.clip));
    useEffect(() => () => void (mounted = Math.max(0, mounted - 1)), []);
    return player;
  },
  useAudioPlayerStatus: () => IDLE,
  setAudioModeAsync: (mode: { allowsRecording?: boolean }) => media.audioMode(mode),
  requestRecordingPermissionsAsync: () => media.askPermission(),
  getRecordingPermissionsAsync: () => media.checkPermission(),
  RecordingPresets: { HIGH_QUALITY: { extension: '.m4a' } },
  useAudioRecorder: () => {
    const [recorder] = useState(makeRecorder);
    // As expo-modules-core: released in a microtask, after the caller's own cleanups have run.
    useEffect(() => () => void Promise.resolve().then(() => recorder.release()), [recorder]);
    return recorder;
  },
};

export const expoSpeech = {
  speak: (text: string, options: SpeakOptions) => media.speak(text, options),
  stop: () => media.speechStop(),
  getAvailableVoicesAsync: () => media.getVoices(),
};

class FakeFile {
  constructor(readonly uri: string) {
    media.paths.push(uri);
  }
  get parentDirectory() {
    return new FakeDirectory({ uri: this.uri.slice(0, this.uri.lastIndexOf('/', this.uri.lastIndexOf('/') - 1) + 1) }, this.uri.split('/').at(-2) ?? '');
  }
  get exists() {
    return media.files.has(this.uri);
  }
  delete() {
    if (!media.files.delete(this.uri)) throw new Error('no such file');
  }
  async bytes() {
    if (!this.exists) throw new Error('no such file');
    return new TextEncoder().encode('TAKE');
  }
}
class FakeDirectory {
  readonly uri: string;
  constructor(parent: { uri: string }, name: string) {
    this.uri = `${parent.uri}${name}/`;
    media.paths.push(this.uri);
  }
  private get inside() {
    return [...media.files].filter((file) => file.startsWith(this.uri));
  }
  get exists() {
    return this.inside.length > 0;
  }
  delete() {
    for (const file of this.inside) media.files.delete(file);
  }
}
export const expoFileSystem = {
  File: FakeFile,
  Directory: FakeDirectory,
  Paths: {
    get cache() {
      return { uri: appCache() };
    },
  },
};
