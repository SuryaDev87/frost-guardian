import iceLongLine2Url from '../assests/snow/ice-long-line-2.png'
import iceLongLine3Url from '../assests/snow/ice-long-line-3.png'
import iceLongLineUrl from '../assests/snow/ice-long-line.png'
import iceShortLine2Url from '../assests/snow/ice-short-line-2.png'
import iceShortLine3Url from '../assests/snow/ice-short-line-3.png'
import iceShortLineUrl from '../assests/snow/ice-short-line.png'
import iceTopLeftLongUrl from '../assests/snow/ice-top-left-long.png'
import iceTopLeftUrl from '../assests/snow/ice-top-left.png'
import iceTopRightUrl from '../assests/snow/ice-top-right.png'

export type SnowCapVariant =
  | 'top-left'
  | 'top-left-long'
  | 'top-right'
  | 'short'
  | 'short-2'
  | 'short-3'
  | 'long'
  | 'long-2'
  | 'long-3'

interface CapSpec {
  src: string
  wrapperClass: string
  imgClass: string
}

const CAP_SPECS: Record<SnowCapVariant, CapSpec> = {
  'top-left': {
    src: iceTopLeftUrl,
    wrapperClass: 'left-0 top-0',
    imgClass: 'w-20 sm:w-24 aspect-square -translate-x-[10%] -translate-y-[40%]',
  },
  'top-left-long': {
    src: iceTopLeftLongUrl,
    wrapperClass: 'left-0 top-0',
    imgClass: 'w-32 sm:w-40 aspect-[3/2] -translate-x-[10%] -translate-y-[42%]',
  },
  'top-right': {
    src: iceTopRightUrl,
    wrapperClass: 'right-0 top-0',
    imgClass: 'w-20 sm:w-24 aspect-square translate-x-[12%] -translate-y-[50%]',
  },
  short: {
    src: iceShortLineUrl,
    wrapperClass: 'left-1/2 top-0 -translate-x-1/2',
    imgClass: 'w-24 sm:w-28 aspect-square -translate-y-[48%]',
  },
  'short-2': {
    src: iceShortLine2Url,
    wrapperClass: 'right-5 top-0',
    imgClass: 'w-22 sm:w-26 aspect-square -translate-y-[50%]',
  },
  'short-3': {
    src: iceShortLine3Url,
    wrapperClass: 'right-5 top-0',
    imgClass: 'w-20 sm:w-24 aspect-square -translate-y-[45%]',
  },
  long: {
    src: iceLongLineUrl,
    wrapperClass: 'left-1/2 top-0 -translate-x-1/2 w-[58%] max-w-[260px]',
    imgClass: 'w-full aspect-[3/2] -translate-y-[50%]',
  },
  'long-2': {
    src: iceLongLine2Url,
    wrapperClass: 'left-1/2 top-0 -translate-x-1/2 w-[56%] max-w-[250px]',
    imgClass: 'w-full aspect-[3/2] -translate-y-[45%]',
  },
  'long-3': {
    src: iceLongLine3Url,
    wrapperClass: 'right-4 top-0 w-[48%] max-w-[220px]',
    imgClass: 'w-full aspect-[3/2] -translate-y-[48%]',
  },
}

export function SnowCap({
  variant,
  className = '',
}: {
  variant: SnowCapVariant
  className?: string
}) {
  const spec = CAP_SPECS[variant]
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 select-none ${spec.wrapperClass} ${className}`}
    >
      <img
        src={spec.src}
        alt=""
        decoding="async"
        loading="lazy"
        className={`block max-w-none opacity-92 drop-shadow-[0_2px_4px_rgba(25,113,164,0.18)] dark:opacity-85 ${spec.imgClass}`}
      />
    </span>
  )
}
