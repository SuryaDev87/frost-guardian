export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name?: string | null
  avatarUrl?: string | null
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const cleanName = (name ?? '').trim()
  const initial = cleanName ? cleanName.charAt(0).toUpperCase() : 'F'
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-14 w-14 text-xl'
        : size === 'xl'
          ? 'h-20 w-20 text-2xl'
          : 'h-9 w-9 text-sm'

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={cleanName || 'Profile'}
        className={`${sizeClass} shrink-0 rounded-full border border-forest-300 object-cover shadow-xs`}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full border border-forest-300 bg-[#145333] font-extrabold text-white shadow-xs`}
    >
      {initial}
    </span>
  )
}

/** Resize an uploaded image file cleanly to <= 160x160 JPEG/WebP data URL for DynamoDB/localStorage. */
export async function resizeAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file.')
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read the selected image.'))
    reader.readAsDataURL(file)
  })

  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return dataUrl
  }

  return new Promise<string>((resolve) => {
    const img = new Image()
    img.onload = () => {
      const size = 160
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      const minSide = Math.min(img.width, img.height)
      const sx = Math.max(0, (img.width - minSide) / 2)
      const sy = Math.max(0, (img.height - minSide) / 2)
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
