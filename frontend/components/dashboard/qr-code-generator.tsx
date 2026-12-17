"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Card, Button, Input, Badge } from "shared-components"
import { Plus, Download, Copy, ExternalLink, Trash2, QrCode, Eye, Pause, Play, Archive, Filter, Pencil } from "lucide-react"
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
        let errorMessage = "Failed to create campaign"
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
      console.error("Failed to create campaign:", error)
      toast.error("Failed to create campaign")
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
    if (!confirm("Archive this campaign? Printed codes will stop working until you restore it.")) return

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
    if (!confirm("Delete this campaign and all its scan history? Printed codes will stop working for good. This cannot be undone.")) return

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
        toast.error(data.error || "Failed to delete campaign")
      }
    } catch (error) {
      console.error("Failed to delete campaign:", error)
      toast.error("Failed to delete campaign")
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

  const getStatusColor = (status: CampaignStatus) => {
    switch (status) {
      case "active": return "bg-green-500/30 text-green-200"
      case "paused": return "bg-yellow-500/30 text-yellow-200"
      case "archived": return "bg-white/20 text-white/75"
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card variant="glass" className="p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-white">QR Code Campaigns</h2>
            <p className="text-white/75 text-sm md:text-base">Create and manage trackable QR codes for your physical ads</p>
          </div>
          <Button
            variant="glass-solid"
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            New Campaign
          </Button>
        </div>
      </Card>

      {/* Create Form */}
      {showCreateForm && (
        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-xl font-semibold text-white mb-4">Create New Campaign</h3>
          <form onSubmit={createCampaign} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-white/80 mb-2">
                  Campaign Name *
                </label>
                <Input
                  variant="glass"
                  placeholder="e.g., 12 Smith St signboard"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-white/80 mb-2">
                  Destination URL *
                </label>
                <Input
                  variant="glass"
                  type="url"
                  placeholder="https://your-agency.com.au/listing"
                  value={formData.destination_url}
                  onChange={(e) => setFormData({ ...formData, destination_url: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                Description (optional)
              </label>
              <Input
                variant="glass"
                placeholder="Brief description of this campaign"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                Cookie Duration (Attribution Window)
              </label>
              <div className="flex gap-3">
                {[30, 60, 90].map((days) => (
                  <Button
                    key={days}
                    type="button"
                    variant={formData.cookie_duration_days === days ? "glass-active" : "glass"}
                    onClick={() => setFormData({ ...formData, cookie_duration_days: days as 30 | 60 | 90 })}
                  >
                    {days} days
                  </Button>
                ))}
              </div>
              <p className="text-xs text-white/75 mt-2">
                How long to track visitors after they scan the QR code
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
                {isCreating ? "Creating..." : "Create Campaign"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Campaign List */}
        <Card variant="glass" className="p-4 md:p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg md:text-xl font-semibold text-white">Your Campaigns</h3>
            <div className="relative flex items-center">
              <div className="absolute left-3 pointer-events-none">
                <Filter className="h-4 w-4 text-white/75" />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="appearance-none bg-white/10 border border-white/20 rounded-xl pl-9 pr-8 py-2 text-sm text-white font-medium shadow-lg shadow-black/10 hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/30 focus:border-white/30 cursor-pointer transition-all duration-200"
              >
                <option value="all" className="bg-zinc-900 text-white">All Campaigns</option>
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
                  <p className="text-white/75">No campaigns yet</p>
                  <p className="text-white/75 text-sm">Create your first QR code campaign above</p>
                </>
              ) : (
                <>
                  <p className="text-white/75">No {statusFilter} campaigns</p>
                  <p className="text-white/75 text-sm">Try changing the filter above</p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {filteredCampaigns.map((campaign) => (
                <div
                  key={campaign.id}
                  onClick={() => setSelectedCampaign(campaign)}
                  className={`p-3 md:p-4 rounded-xl cursor-pointer transition-all duration-200 ${
                    selectedCampaign?.id === campaign.id
                      ? "bg-white/15"
                      : "bg-white/5 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-medium text-white truncate max-w-[200px] md:max-w-none">{campaign.name}</h4>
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
                        >
                          <Play className="h-4 w-4 md:h-5 md:w-5" />
                        </Button>
                      ) : null}
                      {campaign.status !== "archived" && (
                        <Button
                          size="icon"
                          variant="glass"
                          onClick={(e) => {
                            e.stopPropagation()
                            archiveCampaign(campaign.id)
                          }}
                          title="Archive"
                        >
                          <Archive className="h-4 w-4 md:h-5 md:w-5" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="glass"
                        onClick={(e) => {
                          e.stopPropagation()
                          permanentDeleteCampaign(campaign.id)
                        }}
                        title="Delete permanently"
                        className="hover:bg-red-500/20"
                      >
                        <Trash2 className="h-4 w-4 md:h-5 md:w-5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* QR Code Preview */}
        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-lg md:text-xl font-semibold text-white mb-4">QR Code Preview</h3>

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
                  <label className="text-sm text-white/75">Tracking URL</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Input
                      variant="glass"
                      readOnly
                      value={getTrackingUrl(selectedCampaign)}
                      className="text-sm min-w-0"
                    />
                    <Button
                      size="icon"
                      variant="glass"
                      className="shrink-0"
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
                      onClick={() => window.open(getTrackingUrl(selectedCampaign), "_blank")}
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="bg-white/10 rounded-xl p-3 md:p-4">
                    <p className="text-white/75">Attribution Window</p>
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
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <Eye className="w-12 h-12 text-white/75 mx-auto mb-3" />
              <p className="text-white/75">Select a campaign to preview</p>
              <p className="text-white/75 text-sm">Click on any campaign from the list</p>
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
          <p className="text-white/75">Destination</p>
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
        <label htmlFor="edit-url" className="block text-sm text-white/80 mb-1">Destination URL</label>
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
