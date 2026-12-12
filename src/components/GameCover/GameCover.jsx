import { useState } from 'react';

// Game cover with a fallback (e.g. an initials box) when there's no cover or it fails to load
export default function GameCover({ src, alt, className, fallback }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) return fallback;

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
