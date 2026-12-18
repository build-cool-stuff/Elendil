interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

/** On/off switch with a finger-sized hit area */
export function Switch({ checked, onChange, label, disabled }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      disabled={disabled}
      className="-m-2 shrink-0 p-2 disabled:opacity-50"
    >
      <span className={`flex h-7 w-12 rounded-full p-0.5 transition-colors ${checked ? "bg-blue-600" : "bg-white/25"}`}>
        <span className={`h-6 w-6 rounded-full bg-white transition-transform ${checked ? "translate-x-5" : ""}`} />
      </span>
    </button>
  )
}
