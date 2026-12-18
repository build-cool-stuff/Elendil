"use client"

import { useState, useEffect } from "react"
import { Card, Button } from "shared-components"
import { PageHeader } from "@/components/app-shell"
import { Facebook, ExternalLink } from "lucide-react"

export function SettingsPanel() {
  const [metaPixelId, setMetaPixelId] = useState("")
  const [originalPixelId, setOriginalPixelId] = useState("")
  const [metaCapiToken, setMetaCapiToken] = useState("")
  const [isCapiTokenSet, setIsCapiTokenSet] = useState(false)
  const [isLoadingPixel, setIsLoadingPixel] = useState(true)
  const [isSavingPixel, setIsSavingPixel] = useState(false)
  const [pixelSaveStatus, setPixelSaveStatus] = useState<{ type: "success" | "error"; message: string } | null>(null)
  const [isSavingToken, setIsSavingToken] = useState(false)
  const [tokenSaveStatus, setTokenSaveStatus] = useState<{ type: "success" | "error"; message: string } | null>(null)

  // Fetch user settings on mount
  useEffect(() => {
    const controller = new AbortController()
    const fetchSettings = async () => {
      try {
        const res = await fetch("/api/user/settings", { signal: controller.signal })
        if (res.ok) {
          const data = await res.json()
          setMetaPixelId(data.meta_pixel_id || "")
          setOriginalPixelId(data.meta_pixel_id || "")
          setIsCapiTokenSet(!!data.meta_access_token_set)
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
        console.error("Failed to fetch settings:", error)
      } finally {
        if (!controller.signal.aborted) setIsLoadingPixel(false)
      }
    }
    fetchSettings()
    return () => controller.abort()
  }, [])

  // Save Meta Pixel ID
  const saveMetaPixelId = async () => {
    setIsSavingPixel(true)
    setPixelSaveStatus(null)

    try {
      const res = await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meta_pixel_id: metaPixelId.trim() || null }),
      })

      const data = await res.json()

      if (!res.ok) {
        setPixelSaveStatus({ type: "error", message: data.error || "Failed to save" })
        return
      }

      setOriginalPixelId(data.meta_pixel_id || "")
      setPixelSaveStatus({ type: "success", message: data.message })

      // Clear success message after 3 seconds
      setTimeout(() => setPixelSaveStatus(null), 3000)
    } catch {
      setPixelSaveStatus({ type: "error", message: "Failed to save settings" })
    } finally {
      setIsSavingPixel(false)
    }
  }

  const saveMetaCapiToken = async () => {
    if (!metaCapiToken.trim()) return

    setIsSavingToken(true)
    setTokenSaveStatus(null)

    try {
      const res = await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meta_access_token: metaCapiToken.trim() }),
      })

      const data = await res.json()

      if (!res.ok) {
        setTokenSaveStatus({ type: "error", message: data.error || "Failed to save token" })
        return
      }

      setIsCapiTokenSet(!!data.meta_access_token_set)
      setMetaCapiToken("")
      setTokenSaveStatus({ type: "success", message: "Token saved" })
      setTimeout(() => setTokenSaveStatus(null), 3000)
    } catch {
      setTokenSaveStatus({ type: "error", message: "Failed to save token" })
    } finally {
      setIsSavingToken(false)
    }
  }

  const clearMetaCapiToken = async () => {
    setIsSavingToken(true)
    setTokenSaveStatus(null)

    try {
      const res = await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meta_access_token: null }),
      })

      const data = await res.json()

      if (!res.ok) {
        setTokenSaveStatus({ type: "error", message: data.error || "Failed to clear token" })
        return
      }

      setIsCapiTokenSet(!!data.meta_access_token_set)
      setMetaCapiToken("")
      setTokenSaveStatus({ type: "success", message: "Token removed" })
      setTimeout(() => setTokenSaveStatus(null), 3000)
    } catch {
      setTokenSaveStatus({ type: "error", message: "Failed to clear token" })
    } finally {
      setIsSavingToken(false)
    }
  }

  const hasPixelIdChanged = metaPixelId.trim() !== originalPixelId

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Connect your Meta ads account to your QR codes." />

      {/* Meta Pixel Integration - First Section */}
      <Card variant="glass" className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center">
            <Facebook className="h-5 w-5 text-blue-400" />
          </div>
          <div>
            <h3 className="text-xl font-semibold text-white">Meta Pixel</h3>
            <p className="text-white/75 text-sm">Show Facebook and Instagram ads to people who scanned</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="pixel-id" className="text-white/80 font-medium text-sm block mb-2">
              Pixel ID
            </label>
            {isLoadingPixel ? (
              <div className="h-12 bg-white/10 rounded-xl animate-pulse" />
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="pixel-id"
                  type="text"
                  inputMode="numeric"
                  value={metaPixelId}
                  onChange={(e) => setMetaPixelId(e.target.value.replace(/\D/g, ""))}
                  placeholder="1234567890123456"
                  className="h-12 shrink-0 px-4 sm:flex-1 min-w-0 rounded-lg border border-white/25 bg-black/25 text-white placeholder:text-white/55"
                />
                <Button
                  variant="glass-solid"
                  className="h-12 px-6"
                  onClick={saveMetaPixelId}
                  disabled={isSavingPixel || !hasPixelIdChanged}
                >
                  {isSavingPixel ? "Saving..." : "Save"}
                </Button>
              </div>
            )}
            {pixelSaveStatus && (
              <p className={`text-sm mt-2 ${pixelSaveStatus.type === "success" ? "text-green-400" : "text-red-400"}`}>
                {pixelSaveStatus.message}
              </p>
            )}
            <p className="text-white/75 text-sm mt-2">
              Find your Pixel ID in Meta Events Manager under Data Sources. Once saved, each scan is sent to your Pixel.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <a
                href="https://www.facebook.com/business/help/952192354843755"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-blue-300 underline underline-offset-4 hover:text-blue-200 transition-colors"
              >
                How to find your Pixel ID
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://www.youtube.com/watch?v=O6_dtwV88OM"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-blue-300 underline underline-offset-4 hover:text-blue-200 transition-colors"
              >
                Video tutorial
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {originalPixelId && (
            <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center">
                <svg className="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <p className="text-green-300 text-sm font-medium">Pixel Active</p>
                <p className="text-green-200 text-xs">Scans are sent to Meta</p>
              </div>
            </div>
          )}

          <div className="pt-2">
            <label htmlFor="capi-token" className="text-white/80 font-medium text-sm block mb-2">
              Conversions API token (optional)
            </label>
            {isLoadingPixel ? (
              <div className="h-12 bg-white/10 rounded-xl animate-pulse" />
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="capi-token"
                  type="password"
                  autoComplete="off"
                  value={metaCapiToken}
                  onChange={(e) => setMetaCapiToken(e.target.value)}
                  placeholder="Paste the token from Meta"
                  className="h-12 shrink-0 px-4 sm:flex-1 min-w-0 rounded-lg border border-white/25 bg-black/25 text-white placeholder:text-white/55"
                />
                <Button
                  variant="glass"
                  className="h-12 px-6"
                  onClick={saveMetaCapiToken}
                  disabled={isSavingToken || !metaCapiToken.trim()}
                >
                  {isSavingToken ? "Saving..." : "Save"}
                </Button>
                <Button
                  variant="glass"
                  className="h-12 px-6"
                  onClick={clearMetaCapiToken}
                  disabled={isSavingToken || !isCapiTokenSet}
                >
                  Clear
                </Button>
              </div>
            )}
            {tokenSaveStatus && (
              <p className={`text-sm mt-2 ${tokenSaveStatus.type === "success" ? "text-green-400" : "text-red-400"}`}>
                {tokenSaveStatus.message}
              </p>
            )}
            <p className="text-white/75 text-sm mt-2">
              Sends scans to Meta from our server too, so you still count people whose browser blocks the Pixel. We encrypt the token.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
              <a
                href="https://developers.facebook.com/docs/marketing-api/conversions-api/get-started#access-token"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-blue-300 underline underline-offset-4 hover:text-blue-200 transition-colors"
              >
                How to get a token
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://www.youtube.com/watch?v=NIHt513ta9Y"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-blue-300 underline underline-offset-4 hover:text-blue-200 transition-colors"
              >
                Video tutorial
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            {isCapiTokenSet && (
              <p className="text-green-200 text-xs mt-1">Token saved.</p>
            )}
          </div>
        </div>
      </Card>

      <Card variant="glass" className="p-6">
        <h3 className="text-xl font-semibold text-white mb-4">Coming later</h3>
        <div className="space-y-3">
          <div className="bg-white/10 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-white font-medium">Custom Domain</p>
              <p className="text-white/75 text-sm">Use your own domain for QR tracking</p>
            </div>
            <span className="shrink-0 bg-white/20 text-white/75 px-3 py-1 rounded-full text-sm">Not yet</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
