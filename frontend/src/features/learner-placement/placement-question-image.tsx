'use client';

import { useEffect, useState } from 'react';

import { placementTransport } from './placement-transport';

/** A question picture, through a same-origin media grant. */
export function QuestionImage({
  mediaId,
  alt,
}: {
  mediaId: number;
  alt: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // A new grant per try: the signed URL expires.
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    void placementTransport.imageSrc(mediaId).then((value) => {
      if (!live) return;
      if (value === null) setFailed(true);
      else setSrc(value);
    });
    return () => {
      live = false;
    };
  }, [mediaId, tries]);

  if (failed) {
    return (
      <div className="pt-imgerr" role="alert">
        <span>Không tải được hình của câu này.</span>
        <button
          className="btn btn--outline"
          type="button"
          onClick={() => {
            setFailed(false);
            setSrc(null);
            setTries((count) => count + 1);
          }}
        >
          Tải lại hình
        </button>
      </div>
    );
  }
  if (src === null) return <div className="pt-image" aria-busy="true" />;
  return (
    // A plain <img>: the src is a signed same-origin BFF URL.
    <img
      className="pt-image"
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
    />
  );
}
