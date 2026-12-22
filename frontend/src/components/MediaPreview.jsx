import React from 'react';
import { isVideoMedia } from '../api';

export default function MediaPreview({ url, mediaType, alt = 'Media', className = 'w-full h-52 object-cover' }) {
  if (!url) return null;

  if (isVideoMedia(url, mediaType)) {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        className={`${className} bg-slate-900`}
      />
    );
  }

  return <img src={url} alt={alt} className={className} loading="lazy" />;
}