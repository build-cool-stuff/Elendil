"use client"

import { useState, type FormEvent } from "react"
import useSWR from "swr"
import { toast } from "sonner"
import { Card, Button, Input } from "shared-components"
import { Mail } from "lucide-react"
import { SUPPORT_EMAIL } from "@/lib/contact"

interface Ticket {
  id: string
  subject: string
  message: string
  status: "open" | "in_progress" | "resolved" | "closed"
  created_at: string
  ticket_replies: {
    id: string
    author_type: "user" | "admin"
    message: string
    created_at: string
  }[]
}

const STATUS_LABEL: Record<Ticket["status"], string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
}

const textareaClass =
  "w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-white/40"

const fetcher = async (url: string): Promise<Ticket[]> => {
  const res = await fetch(url)
  if (!res.ok) throw new Error("Failed to load tickets")
  return (await res.json()).tickets
}

async function post(url: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (res.ok) return true
    const data = await res.json().catch(() => ({}))
    toast.error(data.error || "Message not sent. Please try again.")
  } catch {
    toast.error("Message not sent. Check your connection and try again.")
  }
  return false
}

export function SupportPanel() {
  const { data: tickets, error, mutate } = useSWR("/api/support/tickets", fetcher, {
    refreshInterval: 30000,
  })
  const [subject, setSubject] = useState("")
  const [message, setMessage] = useState("")
  const [isSending, setIsSending] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSending(true)
    if (await post("/api/support/tickets", { subject, message })) {
      setSubject("")
      setMessage("")
      toast.success("Message sent. The reply will show up on this page.")
      mutate()
    }
    setIsSending(false)
  }

  return (
    <div className="space-y-6">
      <Card variant="glass" className="p-4 md:p-6">
        <h2 className="text-2xl font-bold text-white mb-2">Talk directly to the founder</h2>
        <p className="text-white/80 max-w-xl mb-6">
          Ask a question, report a problem or request a feature. Your message goes straight to the person
          building Elendil.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4 max-w-xl">
          <div>
            <label htmlFor="ticket-subject" className="block text-sm font-medium text-white mb-2">
              Subject
            </label>
            <Input
              id="ticket-subject"
              variant="glass"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={255}
              required
            />
          </div>
          <div>
            <label htmlFor="ticket-message" className="block text-sm font-medium text-white mb-2">
              Message
            </label>
            <textarea
              id="ticket-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={5000}
              required
              className={textareaClass}
            />
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Button type="submit" variant="glass-solid" disabled={isSending}>
              {isSending ? "Sending..." : "Send message"}
            </Button>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=Elendil%20support`}
              className="inline-flex items-center gap-2 text-sm text-white underline underline-offset-4"
            >
              <Mail className="h-4 w-4" />
              Or send an email
            </a>
          </div>
        </form>
      </Card>

      {error && <p className="text-sm text-white">Could not load your past messages.</p>}
      {!!tickets?.length && (
        <Card variant="glass" className="p-4 md:p-6">
          <h3 className="text-lg font-semibold text-white mb-2">Your messages</h3>
          <div className="divide-y divide-white/15">
            {tickets.map((ticket) => (
              <TicketThread key={ticket.id} ticket={ticket} onReply={() => mutate()} />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function TicketThread({ ticket, onReply }: { ticket: Ticket; onReply: () => void }) {
  const [reply, setReply] = useState("")
  const [isSending, setIsSending] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSending(true)
    if (await post(`/api/support/tickets/${ticket.id}`, { message: reply })) {
      setReply("")
      onReply()
    }
    setIsSending(false)
  }

  const messages = [
    {
      id: ticket.id,
      author_type: "user" as const,
      message: ticket.message,
      created_at: ticket.created_at,
    },
    ...ticket.ticket_replies,
  ]

  return (
    <details className="py-3">
      <summary className="flex cursor-pointer items-center justify-between gap-3 text-white">
        <span className="truncate font-medium">{ticket.subject}</span>
        <span className="shrink-0 text-sm text-white/80">{STATUS_LABEL[ticket.status]}</span>
      </summary>
      <div className="mt-4 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl p-3 text-sm ${m.author_type === "admin" ? "bg-white/20" : "bg-white/10"}`}
          >
            <p className="text-white/80 text-xs mb-1">
              {m.author_type === "admin" ? "Elendil" : "You"},{" "}
              {new Date(m.created_at).toLocaleString("en-AU", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
            <p className="whitespace-pre-wrap break-words text-white">{m.message}</p>
          </div>
        ))}
        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            aria-label={`Reply to ${ticket.subject}`}
            rows={2}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Write a reply"
            maxLength={5000}
            required
            className={textareaClass}
          />
          <Button type="submit" size="sm" variant="glass" disabled={isSending}>
            {isSending ? "Sending..." : "Reply"}
          </Button>
        </form>
      </div>
    </details>
  )
}
