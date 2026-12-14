import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Button({ variant = 'default', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'ghost' }) {
  const styles = {
    default: 'bg-stone-700 hover:bg-stone-600 text-stone-100',
    primary: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    ghost: 'bg-transparent hover:bg-stone-800 text-stone-300',
  }[variant]
  return (
    <button
      className={`inline-flex items-center justify-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
      {...rest}
    />
  )
}

export function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-stone-800 bg-stone-900/70">
      <header className="flex items-center justify-between border-b border-stone-800 px-3 py-2">
        <h2 className="text-xs font-semibold tracking-wider text-stone-400 uppercase">{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-300">
      <input type="checkbox" className="size-4 accent-emerald-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
