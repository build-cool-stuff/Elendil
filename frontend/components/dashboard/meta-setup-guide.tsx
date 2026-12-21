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
            with the Facebook account that runs your ads. If you have no Pixel yet, click Connect data, choose Web,
            give it a name and create it. Meta may call it a dataset; it is the same thing.
          </p>
        </Step>

        <Step n={2} title="Copy your Pixel ID">
          <p>
            Pick your Pixel under Data sources. Its ID is the long number shown next to its name and on the Settings tab. Paste it into Pixel ID above and click Save.
          </p>
        </Step>

        <Step n={3} title="Generate a Conversions API token">
          <p>
            On the same Pixel, open the Settings tab and scroll to Conversions API. Under Set up manually (sometimes
            labelled Set up direct integration), click Generate access token and follow the pop-up.
          </p>
          <p>
            Copy the whole token straight away; Meta shows it only once. Paste it into Conversions API token above and
            click Save. We check it with Meta before saving.
          </p>
          <p>
            No Generate access token link? Meta only shows it to people with full control of the business portfolio.
            Ask your business admin to make you an admin, or to generate the token for you.
          </p>
        </Step>

        <Step n={4} title="Send a test event">
          <p>
            In Events Manager, open your Pixel and click the Test events tab. Copy the test code (it looks like
            TEST12345), paste it into Send a test event above and click Send test. A QRCodeScan event marked Server
            should appear in Meta within a minute.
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
