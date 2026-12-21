import { shareImage, shareImageAlt, shareImageSize } from './share-image';

export const alt = shareImageAlt;
export const size = shareImageSize;
export const contentType = 'image/png';

export default function Image() {
  return shareImage();
}
