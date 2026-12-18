import { useEffect, useState } from 'react'

export interface PlaceOption {
  id: string
  name: string
  region: string
  lat: number
  lon: number
}

export const KNOWN_LOCATIONS: PlaceOption[] = [
  { id: 'gwalior', name: 'Gwalior', region: 'Madhya Pradesh', lat: 26.2183, lon: 78.1828 },
  { id: 'morena', name: 'Morena', region: 'Madhya Pradesh', lat: 26.4947, lon: 77.994 },
  { id: 'bhind', name: 'Bhind', region: 'Madhya Pradesh', lat: 26.5649, lon: 78.7873 },
  { id: 'shivpuri', name: 'Shivpuri', region: 'Madhya Pradesh', lat: 25.4234, lon: 77.6612 },
  { id: 'datia', name: 'Datia', region: 'Madhya Pradesh', lat: 25.6653, lon: 78.4609 },
  { id: 'bhopal', name: 'Bhopal', region: 'Madhya Pradesh', lat: 23.2599, lon: 77.4126 },
  { id: 'indore', name: 'Indore', region: 'Madhya Pradesh', lat: 22.7196, lon: 75.8577 },
  { id: 'ujjain', name: 'Ujjain', region: 'Madhya Pradesh', lat: 23.1765, lon: 75.7885 },
  { id: 'jabalpur', name: 'Jabalpur', region: 'Madhya Pradesh', lat: 23.1815, lon: 79.9864 },
  { id: 'sagar', name: 'Sagar', region: 'Madhya Pradesh', lat: 23.8388, lon: 78.7378 },
  { id: 'rewa', name: 'Rewa', region: 'Madhya Pradesh', lat: 24.5362, lon: 81.3037 },
  { id: 'satna', name: 'Satna', region: 'Madhya Pradesh', lat: 24.6005, lon: 80.8322 },
  { id: 'agra', name: 'Agra', region: 'Uttar Pradesh', lat: 27.1767, lon: 78.0081 },
  { id: 'jhansi', name: 'Jhansi', region: 'Uttar Pradesh', lat: 25.4484, lon: 78.5685 },
  { id: 'mathura', name: 'Mathura', region: 'Uttar Pradesh', lat: 27.4924, lon: 77.6737 },
  { id: 'aligarh', name: 'Aligarh', region: 'Uttar Pradesh', lat: 27.8974, lon: 78.088 },
  { id: 'meerut', name: 'Meerut', region: 'Uttar Pradesh', lat: 28.9845, lon: 77.7064 },
  { id: 'bareilly', name: 'Bareilly', region: 'Uttar Pradesh', lat: 28.367, lon: 79.4304 },
  { id: 'lucknow', name: 'Lucknow', region: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462 },
  { id: 'kanpur', name: 'Kanpur', region: 'Uttar Pradesh', lat: 26.4499, lon: 80.3319 },
  { id: 'varanasi', name: 'Varanasi', region: 'Uttar Pradesh', lat: 25.3176, lon: 82.9739 },
  { id: 'prayagraj', name: 'Prayagraj', region: 'Uttar Pradesh', lat: 25.4358, lon: 81.8463 },
  { id: 'gorakhpur', name: 'Gorakhpur', region: 'Uttar Pradesh', lat: 26.7606, lon: 83.3732 },
  { id: 'jaipur', name: 'Jaipur', region: 'Rajasthan', lat: 26.9124, lon: 75.7873 },
  { id: 'alwar', name: 'Alwar', region: 'Rajasthan', lat: 27.553, lon: 76.6346 },
  { id: 'bharatpur', name: 'Bharatpur', region: 'Rajasthan', lat: 27.2152, lon: 77.503 },
  { id: 'sikar', name: 'Sikar', region: 'Rajasthan', lat: 27.6094, lon: 75.1398 },
  { id: 'bikaner', name: 'Bikaner', region: 'Rajasthan', lat: 28.0229, lon: 73.3119 },
  { id: 'jodhpur', name: 'Jodhpur', region: 'Rajasthan', lat: 26.2389, lon: 73.0243 },
  { id: 'kota', name: 'Kota', region: 'Rajasthan', lat: 25.2138, lon: 75.8648 },
  { id: 'udaipur', name: 'Udaipur', region: 'Rajasthan', lat: 24.5854, lon: 73.7125 },
  { id: 'hisar', name: 'Hisar', region: 'Haryana', lat: 29.1492, lon: 75.7217 },
  { id: 'karnal', name: 'Karnal', region: 'Haryana', lat: 29.6857, lon: 76.9905 },
  { id: 'rohtak', name: 'Rohtak', region: 'Haryana', lat: 28.8955, lon: 76.6066 },
  { id: 'sirsa', name: 'Sirsa', region: 'Haryana', lat: 29.5349, lon: 75.0289 },
  { id: 'gurugram', name: 'Gurugram', region: 'Haryana', lat: 28.4595, lon: 77.0266 },
  { id: 'ludhiana', name: 'Ludhiana', region: 'Punjab', lat: 30.901, lon: 75.8573 },
  { id: 'amritsar', name: 'Amritsar', region: 'Punjab', lat: 31.634, lon: 74.8723 },
  { id: 'bathinda', name: 'Bathinda', region: 'Punjab', lat: 30.211, lon: 74.9455 },
  { id: 'patiala', name: 'Patiala', region: 'Punjab', lat: 30.3398, lon: 76.3869 },
  { id: 'jalandhar', name: 'Jalandhar', region: 'Punjab', lat: 31.326, lon: 75.5762 },
  { id: 'chandigarh', name: 'Chandigarh', region: 'Chandigarh', lat: 30.7333, lon: 76.7794 },
  { id: 'delhi', name: 'New Delhi', region: 'Delhi', lat: 28.6139, lon: 77.209 },
  { id: 'dehradun', name: 'Dehradun', region: 'Uttarakhand', lat: 30.3165, lon: 78.0322 },
  { id: 'shimla', name: 'Shimla', region: 'Himachal Pradesh', lat: 31.1048, lon: 77.1734 },
  { id: 'patna', name: 'Patna', region: 'Bihar', lat: 25.5941, lon: 85.1376 },
  { id: 'muzaffarpur', name: 'Muzaffarpur', region: 'Bihar', lat: 26.1209, lon: 85.3647 },
  { id: 'gaya', name: 'Gaya', region: 'Bihar', lat: 24.7914, lon: 85.0002 },
  { id: 'kolkata', name: 'Kolkata', region: 'West Bengal', lat: 22.5726, lon: 88.3639 },
  { id: 'siliguri', name: 'Siliguri', region: 'West Bengal', lat: 26.7271, lon: 88.3953 },
  { id: 'bardhaman', name: 'Bardhaman', region: 'West Bengal', lat: 23.2324, lon: 87.8615 },
  { id: 'bhubaneswar', name: 'Bhubaneswar', region: 'Odisha', lat: 20.2961, lon: 85.8245 },
  { id: 'cuttack', name: 'Cuttack', region: 'Odisha', lat: 20.4625, lon: 85.883 },
  { id: 'sambalpur', name: 'Sambalpur', region: 'Odisha', lat: 21.4669, lon: 83.9812 },
  { id: 'ahmedabad', name: 'Ahmedabad', region: 'Gujarat', lat: 23.0225, lon: 72.5714 },
  { id: 'anand', name: 'Anand', region: 'Gujarat', lat: 22.5645, lon: 72.9289 },
  { id: 'rajkot', name: 'Rajkot', region: 'Gujarat', lat: 22.3039, lon: 70.8022 },
  { id: 'surat', name: 'Surat', region: 'Gujarat', lat: 21.1702, lon: 72.8311 },
  { id: 'nashik', name: 'Nashik', region: 'Maharashtra', lat: 19.9975, lon: 73.7898 },
  { id: 'pune', name: 'Pune', region: 'Maharashtra', lat: 18.5204, lon: 73.8567 },
  { id: 'nagpur', name: 'Nagpur', region: 'Maharashtra', lat: 21.1458, lon: 79.0882 },
  { id: 'mumbai', name: 'Mumbai', region: 'Maharashtra', lat: 19.076, lon: 72.8777 },
  { id: 'hyderabad', name: 'Hyderabad', region: 'Telangana', lat: 17.385, lon: 78.4867 },
  { id: 'warangal', name: 'Warangal', region: 'Telangana', lat: 17.9689, lon: 79.5941 },
  { id: 'vijayawada', name: 'Vijayawada', region: 'Andhra Pradesh', lat: 16.5062, lon: 80.648 },
  { id: 'guntur', name: 'Guntur', region: 'Andhra Pradesh', lat: 16.3067, lon: 80.4365 },
  { id: 'visakhapatnam', name: 'Visakhapatnam', region: 'Andhra Pradesh', lat: 17.6868, lon: 83.2185 },
  { id: 'bengaluru', name: 'Bengaluru', region: 'Karnataka', lat: 12.9716, lon: 77.5946 },
  { id: 'mysuru', name: 'Mysuru', region: 'Karnataka', lat: 12.2958, lon: 76.6394 },
  { id: 'hubballi', name: 'Hubballi', region: 'Karnataka', lat: 15.3647, lon: 75.124 },
  { id: 'chennai', name: 'Chennai', region: 'Tamil Nadu', lat: 13.0827, lon: 80.2707 },
  { id: 'coimbatore', name: 'Coimbatore', region: 'Tamil Nadu', lat: 11.0168, lon: 76.9558 },
  { id: 'madurai', name: 'Madurai', region: 'Tamil Nadu', lat: 9.9252, lon: 78.1198 },
  { id: 'kochi', name: 'Kochi', region: 'Kerala', lat: 9.9312, lon: 76.2673 },
  { id: 'thiruvananthapuram', name: 'Thiruvananthapuram', region: 'Kerala', lat: 8.5241, lon: 76.9366 },
]

const LOCATION_CACHE_KEY = 'fg.locationNames.v1'

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`
}

function readLocationCache(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(LOCATION_CACHE_KEY) ?? '{}') as Record<
      string,
      string
    >
  } catch {
    return {}
  }
}

export function cacheLocationName(lat: number, lon: number, name: string) {
  const clean = name.trim()
  if (!clean) return
  try {
    const cache = readLocationCache()
    cache[coordKey(lat, lon)] = clean
    window.localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Ignore storage errors.
  }
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function formatPlaceLabel(place: Pick<PlaceOption, 'name' | 'region'>): string {
  return place.region ? `${place.name}, ${place.region}` : place.name
}

export function findNearestKnownPlace(
  lat: number,
  lon: number,
  maxKm = 28,
): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  let best: PlaceOption | null = null
  let bestDist = Infinity
  for (const place of KNOWN_LOCATIONS) {
    const dist = haversineKm(lat, lon, place.lat, place.lon)
    if (dist < bestDist) {
      bestDist = dist
      best = place
    }
  }
  if (!best || bestDist > maxKm) return null
  return formatPlaceLabel(best)
}

export function resolveKnownOrCachedLocation(
  lat: number,
  lon: number,
  explicitName?: string,
): string | null {
  if (explicitName?.trim()) return explicitName.trim()
  const cached = readLocationCache()[coordKey(lat, lon)]
  if (cached) return cached
  return findNearestKnownPlace(lat, lon)
}

export async function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceOption[]> {
  const needle = query.trim().toLowerCase()
  const localMatches = needle
    ? KNOWN_LOCATIONS.filter(
        (place) =>
          place.name.toLowerCase().includes(needle) ||
          place.region.toLowerCase().includes(needle),
      ).slice(0, 8)
    : KNOWN_LOCATIONS.slice(0, 8)

  if (needle.length < 2 || import.meta.env.VITEST || typeof fetch !== 'function') {
    return localMatches
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      query.trim(),
    )}&count=6&language=en&format=json`
    const response = await fetch(url, { signal })
    if (!response.ok) return localMatches
    const data = (await response.json()) as {
      results?: Array<{
        id?: number
        name?: string
        admin1?: string
        country?: string
        latitude?: number
        longitude?: number
      }>
    }
    const remote: PlaceOption[] = (data.results ?? [])
      .filter((item) => item.name && item.latitude != null && item.longitude != null)
      .map((item) => ({
        id: `om-${item.id ?? `${item.latitude}-${item.longitude}`}`,
        name: item.name as string,
        region: [item.admin1, item.country].filter(Boolean).join(', '),
        lat: Number((item.latitude as number).toFixed(4)),
        lon: Number((item.longitude as number).toFixed(4)),
      }))

    const seen = new Set(remote.map((item) => `${item.name.toLowerCase()}:${item.lat.toFixed(1)}`))
    const merged = [
      ...remote,
      ...localMatches.filter(
        (item) => !seen.has(`${item.name.toLowerCase()}:${item.lat.toFixed(1)}`),
      ),
    ]
    return merged.slice(0, 8)
  } catch {
    return localMatches
  }
}

export function useResolvedLocationName(
  lat: number,
  lon: number,
  explicitName?: string,
): string | null {
  const syncName = resolveKnownOrCachedLocation(lat, lon, explicitName)
  const [asyncName, setAsyncName] = useState<string | null>(null)

  useEffect(() => {
    if (syncName || import.meta.env.VITEST || typeof fetch !== 'function') return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return

    const controller = new AbortController()
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat,
    )}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { city?: string; locality?: string; principalSubdivision?: string } | null) => {
        if (!data) return
        const place = [data.city || data.locality, data.principalSubdivision]
          .filter(Boolean)
          .join(', ')
        if (place) {
          cacheLocationName(lat, lon, place)
          setAsyncName(place)
        }
      })
      .catch(() => {
        // Offline or network blocked; coordinates remain visible.
      })

    return () => controller.abort()
  }, [lat, lon, syncName])

  return syncName ?? asyncName
}
