/**
 * The learner's takes on disk (Nói, Q385/Q386): deleted as soon as they are no longer needed, and never
 * copied; one is read to be sent only when the learner asks for its tones (M7.2). Nothing here is logged.
 * expo-audio writes them to <cache>/ExpoAudio on iOS and <cache>/Audio on Android (RecordingOptions.fileName).
 * In Expo Go on iOS its <cache> is not expo-file-system's Paths.cache (that one is the project's own
 * folder inside it, seen on the simulator), so a sweep also takes the folder from a recorder's uri.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/
 */
import type { AudioMode } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/** Lesson audio is heard with the iOS ringer switch off; it never plays in the background. */
export const PLAYBACK_MODE: Partial<AudioMode> = { playsInSilentMode: true, shouldPlayInBackground: false, allowsRecording: false };
export const RECORDING_MODE: Partial<AudioMode> = { ...PLAYBACK_MODE, allowsRecording: true };

/** A file that cannot be deleted now is caught by the next sweep. */
export function deleteTake(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    return;
  }
}

function deleteFolder(folder: () => Directory): void {
  try {
    const found = folder();
    if (found.exists) found.delete();
  } catch {
    return;
  }
}

/** Deletes every take, also one left by a run of the app that was killed. */
export function sweepRecordings(recorderUri?: string | null): void {
  const name = Platform.OS === 'ios' ? 'ExpoAudio' : 'Audio';
  deleteFolder(() => new Directory(Paths.cache, name));
  // Only ever the takes folder: a uri that is not inside one is ignored.
  if (recorderUri?.includes(`/${name}/`)) deleteFolder(() => new File(recorderUri).parentDirectory);
}
