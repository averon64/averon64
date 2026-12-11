/**
 * Screenshots of the live projects' home pages: public/assets/projects/sites/<name>-640 and -1080,
 * each as AVIF and as WebP (for browsers without AVIF), all 16:11.
 */
export const shot = (name: string, width: 640 | 1080, format: 'avif' | 'webp') =>
  `/assets/projects/sites/${name}-${width}.${format}`;

export const shotSet = (name: string, format: 'avif' | 'webp') =>
  `${shot(name, 640, format)} 640w, ${shot(name, 1080, format)} 1080w`;
