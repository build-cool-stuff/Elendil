import { ExternalLink } from "lucide-react"

const EVENTS_MANAGER = "https://business.facebook.com/events_manager2"

const links = [
  {
    label: "Meta: Get started with the Conversions API",
    href: "https://developers.facebook.com/docs/marketing-api/conversions-api/get-started",
  },
  {
    label: "Meta: Check your setup with Test Events",
    href: "https://developers.facebook.com/docs/marketing-api/conversions-api/verifying-setup",
  },
  {
    label: "Meta Business Help: Set up a Meta Pixel",
    href: "https://www.facebook.com/business/help/952192354843755",
  },
]

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-xs font-semibold text-blue-200">
        {n}
      </span>
      <div className="space-y-1">
        <p className="text-white text-sm font-medium">{title}</p>
        <div className="text-white/75 text-sm space-y-1">{children}</div>
      </div>
    </li>
  )
}

/** Step-by-step Meta setup, kept next to the fields it fills. */
export function MetaSetupGuide() {
  return (
    <details className="group rounded-xl border border-white/15 bg-white/5 p-4">
      <summary className="cursor-pointer list-none text-sm font-medium text-white">
        <span className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
        Setup guide: connect Meta in about 5 minutes
      </summary>

      <ol className="mt-4 space-y-4">
        <Step n={1} title="Open Events Manager">
          <p>
            Go to{" "}
            <a href={EVENTS_MANAGER} target="_blank" rel="noopener noreferrer" className="text-blue-300 underline underline-offset-4">
              Meta Events Manager
            </a>{" "}
            with the Facebook account that runs your ads. At the top right, pick your business portfolio and ad account.
            Then click Datasets on the left. If the list is empty, click Connect data, choose Web, give it a name and
            create it. Meta now calls a Pixel a dataset; it is the same thing.
          </p>
        </Step>

        <Step n={2} title="Copy your Pixel ID">
          <p>
            Click your Pixel, then its Settings tab. Copy the number under Pixel ID, paste it into Pixel ID above and
            click Save.
          </p>
        </Step>

        <Step n={3} title="Generate a Conversions API token">
          <p>
            Stay on the Settings tab and scroll down to Conversions API. Skip Set up manually and its Get started
            button. Under Set up direct integration, choose Set up without Dataset Quality API and click Generate
            access token. (The Dataset Quality API option is fine too,
            but Meta warns it cannot be turned off later.)
          </p>
          <p>
            The token appears in a grey box. Copy all of it straight away; Meta does not keep it. Paste it into
            Conversions API token above and click Save. We check it with Meta before saving.
          </p>
          <p>
            No Generate access token button? Meta only shows it to people with full control of the business portfolio.
            Ask your business admin to give you full control, or to generate the token for you.
          </p>
        </Step>

        <Step n={4} title="Send a test event">
          <p>
            In Events Manager, open your Pixel and click the Test events tab. Open Confirm that your server&apos;s
            events are set up correctly and copy the code after test_event_code (it looks like TEST12345). Leave that
            page open.
          </p>
          <p>
            Paste the code into Send a test event above and click Send test. Within a minute, a QRCodeScan event
            marked Server and Processed should appear on Meta&apos;s Test events page.
          </p>
        </Step>

        <Step n={5} title="Use your scans in ads (optional)">
          <p>
            Scans arrive as a custom event called QRCodeScan. To show ads to people who scanned, create a Custom
            Audience in Ads Manager, choose Website as the source, pick your Pixel and then the QRCodeScan event. To count scans as results,
            create a Custom Conversion in Events Manager from the same event.
          </p>
        </Step>
      </ol>

      <div className="mt-4 border-t border-white/10 pt-3">
        <p className="text-white/60 text-xs mb-2">Meta&apos;s own guides</p>
        <div className="flex flex-col gap-1.5">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-blue-300 underline underline-offset-4 hover:text-blue-200"
            >
              {link.label}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      </div>
    </details>
  )
}
