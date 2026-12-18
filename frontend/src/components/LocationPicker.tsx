import { Check, LocateFixed, MapPin, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { formatCoordinate } from '../lib/format'
import {
  cacheLocationName,
  formatPlaceLabel,
  KNOWN_LOCATIONS,
  searchLocations,
  useResolvedLocationName,
  type PlaceOption,
} from '../lib/locations'

export function FieldLocationLabel({
  lat,
  lon,
  locationName,
  className = '',
}: {
  lat: number
  lon: number
  locationName?: string
  className?: string
}) {
  const resolved = useResolvedLocationName(lat, lon, locationName)
  const coords = `${formatCoordinate(lat)}, ${formatCoordinate(lon)}`

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${className}`}>
      <MapPin size={15} className="shrink-0 text-[#16a34a] dark:text-[#4ade80]" aria-hidden="true" />
      {resolved ? (
        <>
          <span className="font-semibold text-charcoal">{resolved}</span>
          <span className="rounded-md bg-[#16a34a]/10 px-1.5 py-0.5 font-mono text-xs font-bold text-[#15803d] dark:bg-[#4ade80]/15 dark:text-[#4ade80]">
            ({coords})
          </span>
        </>
      ) : (
        <span className="rounded-md bg-[#16a34a]/10 px-1.5 py-0.5 font-mono text-xs font-bold text-[#15803d] dark:bg-[#4ade80]/15 dark:text-[#4ade80]">
          {coords}
        </span>
      )}
    </span>
  )
}

export function LocationPicker({
  lat,
  lon,
  locationName,
  onSelect,
}: {
  lat: string
  lon: string
  locationName: string
  onSelect: (next: { lat: string; lon: string; locationName: string }) => void
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState(locationName)
  const [results, setResults] = useState<PlaceOption[]>(KNOWN_LOCATIONS.slice(0, 6))
  const [searching, setSearching] = useState(false)
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(
      () => {
        setSearching(true)
        searchLocations(query, controller.signal)
          .then((items) => {
            if (!controller.signal.aborted) setResults(items)
          })
          .finally(() => {
            if (!controller.signal.aborted) setSearching(false)
          })
      },
      query.trim() ? 220 : 0,
    )
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  function choosePlace(place: PlaceOption) {
    const label = formatPlaceLabel(place)
    cacheLocationName(place.lat, place.lon, label)
    setQuery(label)
    setGeoError(null)
    onSelect({
      lat: place.lat.toFixed(4),
      lon: place.lon.toFixed(4),
      locationName: label,
    })
  }

  function handleCurrentLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(t('fields.locationGeoError'))
      return
    }
    setGeoLoading(true)
    setGeoError(null)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = position.coords.latitude
        const nextLon = position.coords.longitude
        setGeoLoading(false)
        onSelect({
          lat: nextLat.toFixed(4),
          lon: nextLon.toFixed(4),
          locationName: '',
        })
      },
      () => {
        setGeoLoading(false)
        setGeoError(t('fields.locationGeoError'))
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  const parsedLat = Number(lat)
  const parsedLon = Number(lon)
  const hasCoords =
    lat.trim() !== '' &&
    lon.trim() !== '' &&
    !Number.isNaN(parsedLat) &&
    !Number.isNaN(parsedLon)

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="fg-label" htmlFor="field-location-search">
            {t('fields.locationSearchLabel')} <span className="text-danger-600">*</span>
          </label>
          <div className="relative">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              id="field-location-search"
              className="fg-input pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('fields.locationSearchPlaceholder')}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleCurrentLocation}
          disabled={geoLoading}
          className="inline-flex min-h-[2.95rem] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-100 disabled:opacity-60"
        >
          <LocateFixed size={15} aria-hidden="true" />
          {t('fields.locationUseCurrent')}
        </button>
      </div>

      {geoError ? <p className="fg-error">{geoError}</p> : null}

      <div className="max-h-40 overflow-y-auto rounded-2xl border border-cream-300 bg-cream-50 p-1.5">
        {searching ? (
          <p className="px-3 py-2 text-xs text-muted">{t('fields.locationSearching')}</p>
        ) : results.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted">{t('fields.locationNoMatch')}</p>
        ) : (
          <ul role="listbox" aria-label={t('fields.locationSearchLabel')} className="space-y-0.5">
            {results.map((place) => {
              const selected =
                hasCoords &&
                Math.abs(parsedLat - place.lat) < 0.002 &&
                Math.abs(parsedLon - place.lon) < 0.002
              return (
                <li key={place.id}>
                  <button
                    type="button"
                    onClick={() => choosePlace(place)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'bg-forest-50 font-bold text-forest-800'
                        : 'text-charcoal hover:bg-cream-200/70'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-semibold">{place.name}</span>
                      {place.region ? (
                        <span className="ml-1.5 text-xs text-muted">{place.region}</span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs">
                      <span className="font-mono font-semibold text-[#15803d] dark:text-[#4ade80]">
                        {place.lat.toFixed(2)}, {place.lon.toFixed(2)}
                      </span>
                      {selected ? (
                        <Check size={14} className="text-forest-700" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {hasCoords ? (
        <p className="flex flex-wrap items-center gap-1.5 rounded-xl border border-forest-200 bg-forest-50 px-3 py-2 text-xs font-semibold text-forest-800">
          <MapPin size={14} className="text-[#16a34a] dark:text-[#4ade80]" aria-hidden="true" />
          <span>{t('fields.locationSelected')}:</span>
          {locationName ? <span>{locationName} ·</span> : null}
          <span className="font-mono font-bold text-[#15803d] dark:text-[#4ade80]">
            {formatCoordinate(parsedLat)}, {formatCoordinate(parsedLon)}
          </span>
        </p>
      ) : null}
    </div>
  )
}
