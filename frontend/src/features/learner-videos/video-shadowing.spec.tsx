import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VideoShadowing } from './video-shadowing';

const getUserMedia = vi.fn();

beforeEach(() => {
  getUserMedia.mockReset();
  vi.stubGlobal('MediaRecorder', class {});
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('VideoShadowing', () => {
  it('marks the record button aria-disabled, keeping focus, while the browser asks for the microphone', async () => {
    getUserMedia.mockReturnValue(new Promise(() => undefined));
    const onRecord = vi.fn();
    render(<VideoShadowing onRecord={onRecord} />);
    const record = screen.getByRole('button', { name: 'Shadowing (ghi âm)' });
    record.focus();
    await act(async () => fireEvent.click(record));
    expect(record).toHaveAttribute('aria-disabled', 'true');
    expect(record).not.toBeDisabled();
    expect(document.activeElement).toBe(record);
    await act(async () => fireEvent.click(record));
    expect(onRecord).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
