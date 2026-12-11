'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

import { levelLabel } from '@/features/admin-shell/admin-labels';
import { SESSION_LOGIN_PATH } from '@/features/content/content-values';

import {
  callVideoApi,
  metadataBody,
  videoErrorMessage,
  type MetadataInput,
} from './video-editor-values';

type Level = { id: number; code: string };

export const EMPTY_METADATA: MetadataInput = {
  youtubeUrl: '',
  title: '',
  channel: '',
  description: '',
  levelId: '',
  orderIndex: '1',
};

/** Fields of the "Thông tin video" card (admin/video-editor.html). */
export function VideoMetadataFields({
  value,
  onChange,
  levels,
  invalid,
}: {
  value: MetadataInput;
  onChange: (next: MetadataInput) => void;
  levels: Level[];
  invalid?: keyof MetadataInput | null;
}) {
  const field = (key: keyof MetadataInput) => ({
    id: `video-${key}`,
    className: 'adm-input',
    value: value[key],
    'aria-invalid': invalid === key || undefined,
    'aria-describedby': invalid === key ? 'video-metadata-error' : undefined,
    onChange: (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => onChange({ ...value, [key]: event.target.value }),
  });
  const label = (key: keyof MetadataInput, text: string, required = false) => (
    <label className="adm-field__label" htmlFor={`video-${key}`}>
      {text}
      {required ? <span aria-hidden="true"> *</span> : null}
    </label>
  );
  return (
    <div className="adm-video-form">
      <div className="adm-field adm-video-form__full">
        {label('youtubeUrl', 'URL YouTube', true)}
        <input {...field('youtubeUrl')} type="url" required maxLength={2048} />
        <p className="adm-video-hint">
          Hỗ trợ dạng watch?v=… hoặc youtu.be/…; không nhận link riêng tư.
        </p>
      </div>
      <div className="adm-field">
        {label('title', 'Tiêu đề', true)}
        <input {...field('title')} required maxLength={200} />
      </div>
      <div className="adm-field">
        {label('channel', 'Kênh')}
        <input {...field('channel')} maxLength={120} />
      </div>
      <div className="adm-field">
        {label('levelId', 'Cấp HSK', true)}
        <select {...field('levelId')} required>
          <option value="">Chọn cấp</option>
          {levels.map((level) => (
            <option key={level.id} value={level.id}>
              {levelLabel(level.code)}
            </option>
          ))}
        </select>
      </div>
      <div className="adm-field">
        {label('orderIndex', 'Thứ tự', true)}
        <input
          {...field('orderIndex')}
          type="number"
          min={1}
          max={1_000_000}
          required
        />
      </div>
      <div className="adm-field adm-video-form__full">
        {label('description', 'Mô tả')}
        <textarea {...field('description')} rows={2} maxLength={2000} />
      </div>
    </div>
  );
}

/** "Thêm video": creates the draft, then opens the editor to add subtitles. */
export function VideoCreateForm({ levels }: { levels: Level[] }) {
  const router = useRouter();
  const [value, setValue] = useState<MetadataInput>(EMPTY_METADATA);
  const [error, setError] = useState<{
    text: string;
    field: keyof MetadataInput | null;
  } | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const built = metadataBody(value);
    if ('issue' in built) {
      setError({ text: built.issue, field: built.field });
      document.getElementById(`video-${built.field}`)?.focus();
      return;
    }
    setPending(true);
    setError(null);
    const result = await callVideoApi<{ videoId: number }>(
      '/api/admin/videos',
      'POST',
      built.body,
    );
    if (result.ok) {
      router.push(`/admin/videos/${result.data.videoId}`);
      return;
    }
    setPending(false);
    if (result.status === 401) router.replace(SESSION_LOGIN_PATH);
    else
      setError({
        text: videoErrorMessage(result.status, result.code),
        field: null,
      });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-busy={pending}
    >
      <fieldset className="adm-video-fieldset" disabled={pending}>
        <VideoMetadataFields
          value={value}
          onChange={setValue}
          levels={levels}
          invalid={error?.field ?? null}
        />
        <p className="adm-form-error" id="video-metadata-error" role="alert">
          {error?.text ?? ''}
        </p>
        <div>
          <button className="adm-btn adm-btn--primary" type="submit">
            {pending ? 'Đang tạo…' : 'Tạo video'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
