import workerUrl from 'browser-image-compression/dist/browser-image-compression.js?url'

export const imagePolicies = {
  avatar: { maxWidthOrHeight: 1024, maxSizeMB: 0.35, initialQuality: 0.9, uploadBytes: 512 * 1024 },
  cover: {
    maxWidthOrHeight: 2560,
    maxSizeMB: 1.5,
    initialQuality: 0.95,
    uploadBytes: 2 * 1024 ** 2,
  },
  attachment: {
    maxWidthOrHeight: 2048,
    maxSizeMB: 2,
    initialQuality: 0.9,
    uploadBytes: 3 * 1024 ** 2,
  },
} as const
export type ImageKind = keyof typeof imagePolicies

async function dimensions(file: Blob) {
  const bitmap = await createImageBitmap(file)
  try {
    return { width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

/** Shared by profile, cover, post, seminar and information-page uploads. */
export async function prepareImage(
  original: File,
  kind: ImageKind,
  options: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {},
): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(original.type))
    throw new Error('JPG, PNG, WebP 사진을 선택해 주세요.')
  if (!original.size || original.size > 10 * 1024 ** 2)
    throw new Error('원본 사진은 10MB 이하로 선택해 주세요.')
  options.signal?.throwIfAborted()
  const policy = imagePolicies[kind]
  const size = await dimensions(original).catch(() => {
    throw new Error('사진을 읽을 수 없습니다. 정상적인 이미지 파일을 선택해 주세요.')
  })
  options.signal?.throwIfAborted()
  const longest = Math.max(size.width, size.height)
  const filename = (original.name.replace(/\.[^.]+$/, '') || kind) + '.webp'
  // Do not re-encode an already suitable WebP, even at a higher initialQuality.
  if (
    original.type === 'image/webp' &&
    longest <= policy.maxWidthOrHeight &&
    original.size <= policy.maxSizeMB * 1024 ** 2
  ) {
    options.onProgress?.(100)
    return new File([original], filename, {
      type: 'image/webp',
      lastModified: original.lastModified,
    })
  }
  const { default: compress } = await import('browser-image-compression')
  options.signal?.throwIfAborted()
  const compressed = await compress(original, {
    maxSizeMB: policy.maxSizeMB,
    maxWidthOrHeight: Math.min(longest, policy.maxWidthOrHeight),
    initialQuality: policy.initialQuality,
    fileType: 'image/webp',
    useWebWorker: true,
    libURL: new URL(workerUrl, window.location.href).href,
    preserveExif: false,
    ...options,
  })
  options.signal?.throwIfAborted()
  if (compressed.type !== 'image/webp')
    throw new Error('이 브라우저는 WebP 압축을 지원하지 않습니다. 최신 브라우저를 사용해 주세요.')
  if (compressed.size > policy.uploadBytes)
    throw new Error('사진 용량을 충분히 줄이지 못했습니다. 다른 사진을 선택해 주세요.')
  const output = await dimensions(compressed)
  if (Math.max(output.width, output.height) > Math.min(longest, policy.maxWidthOrHeight))
    throw new Error('사진 해상도를 줄이지 못했습니다. 다른 사진을 선택해 주세요.')
  return new File([compressed], filename, {
    type: 'image/webp',
    lastModified: original.lastModified,
  })
}
