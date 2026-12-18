"use client"

import { useRef, useState } from "react"
import { toast } from "sonner"
import { Card, Button, Input, Badge } from "shared-components"
import { Plus, Download, Copy, ExternalLink, Trash2, QrCode, Eye, Pause, Play, Archive, Filter, Pencil } from "lucide-react"
import { PageHeader } from "@/components/app-shell"
import type { CampaignStatus } from "@/lib/supabase/types"
import type { CampaignWithStats } from "@/hooks/use-campaigns"
import type { KeyedMutator } from "swr"

type StatusFilter = "all" | "active" | "paused" | "archived"

interface QRCodeGeneratorProps {
  campaigns: CampaignWithStats[]
  isLoading: boolean
  mutate: KeyedMutator<CampaignWithStats[]>
}

export function QRCodeGenerator({ campaigns, isLoading, mutate }: QRCodeGeneratorProps) {
  const [isCreating, setIsCreating] = useState(false)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignWithStats | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")

  const previewRef = useRef<HTMLDivElement>(null)

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    destination_url: "",
    cookie_duration_days: 30 as 30 | 60 | 90,
  })

  async function createCampaign(e: React.FormEvent) {
    e.preventDefault()
    setIsCreating(true)

    try {
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (response.ok) {
        const data = await response.json()
        mutate((current) => [data.campaign, ...(current ?? [])], false)
        setShowCreateForm(false)
        setFormData({
          name: "",
          description: "",
          destination_url: "",
          cookie_duration_days: 30,
        })
        setSelectedCampaign(data.campaign)
      } else {
        // Handle error response - might be empty or invalid JSON
        let errorMessage = "Could not create the QR code. Please try again."
        try {
          const errorBody = await response.text()
          if (errorBody) {
            const error = JSON.parse(errorBody)
            errorMessage = error.error || errorMessage
          }
        } catch {
          // Response was empty or not JSON
          errorMessage = `Server error (${response.status})`
        }
        toast.error(errorMessage)
      }
    } catch (error) {
      console.error("Could not create the QR code. Please try again.:", error)
      toast.error("Could not create the QR code. Please try again.")
    } finally {
      setIsCreating(false)
    }
  }

  async function updateCampaignStatus(campaignId: string, status: CampaignStatus) {
    try {
      const response = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      })

      if (response.ok) {
        mutate(
          (current) => current?.map((c) => (c.id === campaignId ? { ...c, status } : c)),
          false
        )
        if (selectedCampaign?.id === campaignId) {
          setSelectedCampaign({ ...selectedCampaign, status })
        }
      } else {
        toast.error("Could not change the status. Please try again.")
      }
    } catch (error) {
      console.error("Failed to update campaign:", error)
      toast.error("Could not change the status. Please try again.")
    }
  }

  async function saveDetails(campaignId: string, details: { name: string; destination_url: string }) {
    try {
      const response = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        toast.error(data.error || "Could not save changes. Please try again.")
        return false
      }
      mutate((current) => current?.map((c) => (c.id === campaignId ? { ...c, ...data.campaign } : c)), false)
      setSelectedCampaign((current) =>
        current?.id === campaignId ? { ...current, ...data.campaign } : current
      )
      toast.success("Saved. Printed codes now open the new link.")
      return true
    } catch {
      toast.error("Could not save changes. Check your connection and try again.")
      return false
    }
  }

  async function archiveCampaign(campaignId: string) {
    if (!confirm("Archive this QR code? Printed codes will stop working until you restore it.")) return

    try {
      const response = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "archived" }),
      })

      if (response.ok) {
        mutate(
          (current) =>
            current?.map((c) =>
              c.id === campaignId ? { ...c, status: "archived" as CampaignStatus } : c
            ),
          false
        )
        if (selectedCampaign?.id === campaignId) {
          setSelectedCampaign({ ...selectedCampaign, status: "archived" })
        }
      }
    } catch (error) {
      console.error("Failed to archive campaign:", error)
    }
  }

  async function permanentDeleteCampaign(campaignId: string) {
    if (!confirm("Delete this QR code and all its scan history? Printed codes will stop working for good. This cannot be undone.")) return

    try {
      const response = await fetch(`/api/campaigns/${campaignId}`, {
        method: "DELETE",
      })

      if (response.ok) {
        mutate((current) => current?.filter((c) => c.id !== campaignId), false)
        if (selectedCampaign?.id === campaignId) {
          setSelectedCampaign(null)
        }
      } else {
        const data = await response.json().catch(() => ({}))
        console.error("Delete failed:", response.status, data)
        toast.error(data.error || "Could not delete it. Please try again.")
      }
    } catch (error) {
      console.error("Could not delete it. Please try again.:", error)
      toast.error("Could not delete it. Please try again.")
    }
  }

  const filteredCampaigns = campaigns.filter(campaign => {
    if (statusFilter === "all") return true
    return campaign.status === statusFilter
  })

  function copyToClipboard(text: string, id: string) {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  function downloadQRCode(campaign: CampaignWithStats) {
    if (!campaign.qr_code_data_url) return

    const link = document.createElement("a")
    link.download = `qr-${campaign.tracking_code}.png`
    link.href = campaign.qr_code_data_url
    link.click()
  }

  function downloadSvg(campaign: CampaignWithStats) {
    if (!campaign.qr_code_svg) return
    const url = URL.createObjectURL(new Blob([campaign.qr_code_svg], { type: "image/svg+xml" }))
    const link = document.createElement("a")
    link.download = `qr-${campaign.tracking_code}.svg`
    link.href = url
    link.click()
    URL.revokeObjectURL(url)
  }

  // Use stored tracking_base_url or fall back to current origin
  const getTrackingUrl = (campaign: CampaignWithStats) => {
    const code = campaign.slug || campaign.tracking_code
    const baseUrl = campaign.tracking_base_url || window.location.origin
    return `${baseUrl}/go/${code}`
  }

  // On phones the preview sits under the list, so bring it into view
  const selectCampaign = (campaign: CampaignWithStats) => {
    setSelectedCampaign(campaign)
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
    }
  }

  const getStatusColor = (status: CampaignStatus) => {
    switch (status) {
      case "active": return "bg-green-500/30 text-green-200"
      case "paused": return "bg-yellow-500/30 text-yellow-200"
      case "archived": return "bg-white/20 text-white/75"
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="QR codes" description="Make a code for each sign, flyer or letterbox drop.">
        <Button
          variant="glass-solid"
          size="xl"
          aria-expanded={showCreateForm}
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="w-full sm:w-auto"
        >
          <Plus aria-hidden />
          New QR code
        </Button>
      </PageHeader>

      {/* Create Form */}
      {showCreateForm && (
        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-xl font-semibold text-white mb-4">New QR code</h3>
          <form onSubmit={createCampaign} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="new-name" className="block text-sm font-medium text-white/80 mb-2">
                  Name
                </label>
                <Input
                  variant="glass"
                  id="new-name"
                  placeholder="e.g., 12 Smith St signboard"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label htmlFor="new-url" className="block text-sm font-medium text-white/80 mb-2">
                  Link to open when scanned
                </label>
                <Input
                  variant="glass"
                  id="new-url"
                  type="url"
                  placeholder="https://your-agency.com.au/listing"
                  value={formData.destination_url}
                  onChange={(e) => setFormData({ ...formData, destination_url: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="new-notes" className="block text-sm font-medium text-white/80 mb-2">
                Notes (optional)
              </label>
              <Input
                variant="glass"
                id="new-notes"
                  placeholder="Where you put it, or how many you printed"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
            <div>
              <p id="remember-label" className="mb-2 text-sm font-medium text-white/80">
                Remember each visitor for
              </p>
              <div className="flex gap-3" role="group" aria-labelledby="remember-label">
                {[30, 60, 90].map((days) => (
                  <Button
                    key={days}
                    type="button"
                    aria-pressed={formData.cookie_duration_days === days}
                    variant={formData.cookie_duration_days === days ? "glass-active" : "glass"}
                    onClick={() => setFormData({ ...formData, cookie_duration_days: days as 30 | 60 | 90 })}
                  >
                    {days} days
                  </Button>
                ))}
              </div>
              <p className="text-xs text-white/75 mt-2">
                Someone who scans again in this time counts as the same person, so you pay for them once.
              </p>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button
                type="button"
                variant="glass"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="glass-solid"
                disabled={isCreating}
              >
                {isCreating ? "Creating..." : "Create QR code"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Campaign List */}
        <Card variant="glass" className="p-4 md:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg md:text-xl font-semibold text-white">Your codes</h3>
            <div className="relative flex items-center">
              <div className="absolute left-3 pointer-events-none">
                <Filter className="h-4 w-4 text-white/75" />
              </div>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="appearance-none bg-white/10 border border-white/20 rounded-xl pl-9 pr-8 py-2 text-sm text-white font-medium shadow-lg shadow-black/10 hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white/30 cursor-pointer transition-all duration-200"
              >
                <option value="all" className="bg-zinc-900 text-white">All</option>
                <option value="active" className="bg-zinc-900 text-white">Active</option>
                <option value="paused" className="bg-zinc-900 text-white">Paused</option>
                <option value="archived" className="bg-zinc-900 text-white">Archived</option>
              </select>
              <div className="absolute right-3 pointer-events-none">
                <svg className="h-4 w-4 text-white/75" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="p-4 rounded-xl bg-white/5 animate-pulse">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="h-5 w-36 bg-white/10 rounded" />
                        <div className="h-5 w-14 bg-white/10 rounded-full" />
                      </div>
                      <div className="h-4 w-48 bg-white/10 rounded" />
                    </div>
                    <div className="flex items-center gap-1 ml-2">
                      <div className="h-9 w-9 bg-white/10 rounded-lg" />
                      <div className="h-9 w-9 bg-white/10 rounded-lg" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCampaigns.length === 0 ? (
            <div className="text-center py-8">
              <QrCode className="w-12 h-12 text-white/75 mx-auto mb-3" />
              {campaigns.length === 0 ? (
                <>
                  <p className="text-white/75">No QR codes yet</p>
                  <p className="text-white/75 text-sm">Press New QR code to make your first one</p>
                </>
              ) : (
                <>
                  <p className="text-white/75">No {statusFilter} codes</p>
                  <p className="text-white/75 text-sm">Try changing the filter above</p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3 lg:max-h-[640px] lg:overflow-y-auto">
              {filteredCampaigns.map((campaign) => (
                <div
                  key={campaign.id}
                  onClick={() => selectCampaign(campaign)}
                  className={`p-3 md:p-4 rounded-xl cursor-pointer transition-all duration-200 ${
                    selectedCampaign?.id === campaign.id
                      ? "bg-white/15"
                      : "bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="min-w-0 font-medium text-white">
                          {/* Clicks bubble to the row. The button makes it work from a keyboard. */}
                          <button
                            type="button"
                            aria-pressed={selectedCampaign?.id === campaign.id}
                            className="max-w-full rounded text-left [overflow-wrap:anywhere]"
                          >
                            {campaign.name}
                          </button>
                        </h4>
                        <Badge className={getStatusColor(campaign.status)}>
                          {campaign.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-white/75 truncate mt-1">
                        {campaign.destination_url}
                      </p>
                      {campaign.stats && (
                        <p className="text-sm text-white/80 mt-1">
                          {campaign.stats.total_scans} scan{campaign.stats.total_scans === 1 ? "" : "s"}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {campaign.status === "active" ? (
                        <Button
                          size="icon"
                          variant="glass"
                          onClick={(e) => {
                            e.stopPropagation()
                            updateCampaignStatus(campaign.id, "paused")
                          }}
                          title="Pause"
                          aria-label={`Pause ${campaign.name}`}
                        >
                          <Pause className="h-4 w-4 md:h-5 md:w-5" />
                        </Button>
                      ) : campaign.status === "paused" ? (
                        <Button
                          size="icon"
                          variant="glass"
                          onClick={(e) => {
                            e.stopPropagation()
                            updateCampaignStatus(campaign.id, "active")
                          }}
                          title="Activate"
                          aria-label={`Activate ${campaign.name}`}
                        >
                          <Play className="h-4 w-4 md:h-5 md:w-5" />
                        </Button>
                      ) : campaign.status === "archived" ? (
                        <Button
                          size="icon"
                          variant="glass"
                          onClick={(e) => {
                            e.stopPropagation()
                            updateCampaignStatus(campaign.id, "active")
                          }}
                          title="Restore"
                          aria-label={`Restore ${campaign.name}`}
                        >
                          <Play className="h-4 w-4 md:h-5 md:w-5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Selected code */}
        <Card ref={previewRef} variant="glass" className="scroll-mt-20 p-4 md:p-6 lg:self-start">
          <h3 className="mb-4 text-lg font-semibold text-white md:text-xl">
            {selectedCampaign?.name ?? "Preview"}
          </h3>

          {selectedCampaign ? (
            <div className="space-y-4">
              {/* QR Code Display */}
              <div className="bg-white/10 rounded-2xl p-4 md:p-6 flex items-center justify-center overflow-hidden">
                {selectedCampaign.qr_code_svg ? (
                  <div
                    className="w-40 h-40 md:w-48 md:h-48 [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-full [&>svg]:h-full"
                    dangerouslySetInnerHTML={{ __html: selectedCampaign.qr_code_svg }}
                  />
                ) : (
                  <div className="w-40 h-40 md:w-48 md:h-48 flex items-center justify-center text-gray-400">
                    No QR Code
                  </div>
                )}
              </div>

              {/* Campaign Info */}
              <div className="space-y-3">
                <div>
                  <label htmlFor="scan-link" className="text-sm text-white/75">Link inside the code</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Input
                      variant="glass"
                      id="scan-link"
                      readOnly
                      value={getTrackingUrl(selectedCampaign)}
                      className="text-sm min-w-0"
                    />
                    <Button
                      size="icon"
                      variant="glass"
                      className="shrink-0"
                      aria-label={copiedId === "url" ? "Copied" : "Copy link"}
                      onClick={() => copyToClipboard(
                        getTrackingUrl(selectedCampaign),
                        "url"
                      )}
                    >
                      <Copy className={`h-4 w-4 ${copiedId === "url" ? "text-green-400" : ""}`} />
                    </Button>
                    <Button
                      size="icon"
                      variant="glass"
                      className="shrink-0"
                      aria-label="Open link in a new tab"
                      onClick={() => window.open(getTrackingUrl(selectedCampaign), "_blank")}
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="bg-white/10 rounded-xl p-3 md:p-4">
                    <p className="text-white/75">Remembers visitors for</p>
                    <p className="text-white font-medium">{selectedCampaign.cookie_duration_days} days</p>
                  </div>
                  <div className="bg-white/10 rounded-xl p-3 md:p-4">
                    <p className="text-white/75">Scans</p>
                    <p className="text-white font-medium">{selectedCampaign.stats?.total_scans ?? 0}</p>
                  </div>
                </div>

                <EditCampaignForm
                  key={selectedCampaign.id}
                  campaign={selectedCampaign}
                  onSave={(details) => saveDetails(selectedCampaign.id, details)}
                />

                {/* Actions */}
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button
                    variant="glass-solid"
                    className="flex-1"
                    onClick={() => downloadQRCode(selectedCampaign)}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Download PNG
                  </Button>
                  <Button
                    variant="glass"
                    className="flex-1"
                    onClick={() => downloadSvg(selectedCampaign)}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Download SVG (print)
                  </Button>
                </div>
                <div className="flex gap-3 border-t border-white/10 pt-4">
                  {selectedCampaign.status !== "archived" && (
                    <Button variant="glass" className="flex-1" onClick={() => archiveCampaign(selectedCampaign.id)}>
                      <Archive aria-hidden />
                      Archive
                    </Button>
                  )}
                  <Button
                    variant="glass"
                    className="flex-1 text-red-200 hover:bg-red-500/20"
                    onClick={() => permanentDeleteCampaign(selectedCampaign.id)}
                  >
                    <Trash2 aria-hidden />
                    Delete
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <Eye className="w-12 h-12 text-white/75 mx-auto mb-3" />
              <p className="text-white/75">Pick a code to see it</p>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

/** The code itself never changes, so the link can change after printing */
function EditCampaignForm({
  campaign,
  onSave,
}: {
  campaign: CampaignWithStats
  onSave: (details: { name: string; destination_url: string }) => Promise<boolean>
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [name, setName] = useState(campaign.name)
  const [url, setUrl] = useState(campaign.destination_url)

  if (!isEditing) {
    return (
      <div className="flex items-center justify-between gap-3 bg-white/10 rounded-xl p-3 md:p-4 text-sm">
        <div className="min-w-0">
          <p className="text-white/75">Opens</p>
          <p className="text-white font-medium truncate">{campaign.destination_url}</p>
        </div>
        <Button
          size="sm"
          variant="glass"
          className="shrink-0"
          onClick={() => {
            setName(campaign.name)
            setUrl(campaign.destination_url)
            setIsEditing(true)
          }}
        >
          <Pencil className="mr-2 h-4 w-4" />
          Edit
        </Button>
      </div>
    )
  }

  return (
    <form
      className="space-y-3 bg-white/10 rounded-xl p-3 md:p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setIsSaving(true)
        if (await onSave({ name, destination_url: url })) setIsEditing(false)
        setIsSaving(false)
      }}
    >
      <div>
        <label htmlFor="edit-name" className="block text-sm text-white/80 mb-1">Name</label>
        <Input id="edit-name" variant="glass" value={name} onChange={(e) => setName(e.target.value)} maxLength={255} required />
      </div>
      <div>
        <label htmlFor="edit-url" className="block text-sm text-white/80 mb-1">Link to open when scanned</label>
        <Input id="edit-url" variant="glass" type="url" value={url} onChange={(e) => setUrl(e.target.value)} required />
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" size="sm" variant="glass" onClick={() => setIsEditing(false)}>Cancel</Button>
        <Button type="submit" size="sm" variant="glass-solid" disabled={isSaving}>
          {isSaving ? "Saving..." : "Save"}
        </Button>
      </div>
    </form>
  )
}
