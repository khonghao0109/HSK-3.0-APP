/** Jest has Node's FormData; this puts in the phone's: React Native's with Expo's runtime patch, read by expo/fetch's own converter. */
import { convertFormDataAsync } from 'expo/src/winter/fetch/convertFormData';

const { installFormDataPatch } = jest.requireActual<typeof import('expo/src/winter/FormData')>('expo/src/winter/FormData');
const { default: PhoneFormData } = jest.requireActual<{ default: typeof FormData }>('react-native/Libraries/Network/FormData');

export function withPhoneFormData() {
  const node = globalThis.FormData;
  beforeAll(() => void (globalThis.FormData = installFormDataPatch(PhoneFormData) as never));
  afterAll(() => void (globalThis.FormData = node));
}

/** A form as it goes on the wire, with the boundary "B". */
export async function wire(form: unknown): Promise<string> {
  const sent = await convertFormDataAsync(form as FormData, 'B');
  return new TextDecoder().decode(sent.body);
}
