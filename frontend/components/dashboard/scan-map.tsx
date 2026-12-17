"use client"

import { useEffect, useRef } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import type { LocationStat } from "@/hooks/use-analytics"

const AUSTRALIA: L.LatLngBoundsLiteral = [
  [-43.7, 112.9],
  [-10.6, 153.7],
]

export type MappedLocation = LocationStat & { latitude: number; longitude: number }

/** Circle area grows with scan count */
export default function ScanMap({ locations }: { locations: MappedLocation[] }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const map = L.map(containerRef.current!, { scrollWheelZoom: false }).fitBounds(AUSTRALIA)
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 16,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()

    const max = Math.max(1, ...locations.map((l) => l.scans))
    for (const location of locations) {
      // textContent, not HTML: place names come from an outside service
      const tooltip = document.createElement("span")
      const place = [location.name, location.state, location.postcode].filter(Boolean).join(" ")
      tooltip.textContent = `${place}: ${location.scans} scan${location.scans === 1 ? "" : "s"}`

      L.circleMarker([location.latitude, location.longitude], {
        radius: 7 + 23 * Math.sqrt(location.scans / max),
        color: "#ffffff",
        weight: 2,
        fillColor: "#e8590c",
        fillOpacity: 0.65,
      })
        .bindTooltip(tooltip)
        .addTo(layer)
    }

    if (locations.length) {
      map.fitBounds(L.latLngBounds(locations.map((l) => [l.latitude, l.longitude])), {
        padding: [40, 40],
        maxZoom: 12,
      })
    } else {
      map.fitBounds(AUSTRALIA)
    }
  }, [locations])

  // isolate keeps Leaflet's high z-index layers under the mobile menu
  return <div ref={containerRef} className="isolate h-[60vh] min-h-80 w-full rounded-2xl" />
}
