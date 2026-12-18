'use client'

import { useEffect, useRef, type ReactNode } from 'react'

export const APP_NAME = 'Tymovka'

export function Logo({ className = 'h-9 w-9' }: { className?: string }) {
  return <img src="/logo-192.png" alt="" width={36} height={36} className={`${className} rounded-[9px]`} />
}

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <Logo className="h-8 w-8" />
      <span className="display text-xl">{APP_NAME}</span>
    </div>
  )
}

export function Spinner({ label = 'Načítám…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-mute" role="status">
      <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-line border-t-ink" />
      <span className="text-sm">{label}</span>
    </div>
  )
}

type ModalProps = {
  open: boolean
  title: string
  children: ReactNode
  onClose: () => void
  actions?: ReactNode
  wide?: boolean
}

export function Modal({ open, title, children, onClose, actions, wide }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-md'} rounded-xl border border-line bg-card p-0 text-ink shadow-[0_24px_60px_-20px_rgba(23,22,26,0.45)] backdrop:bg-ink/45`}
    >
      {open && (
        <div className="flex max-h-[86vh] flex-col">
          <h2 className="display border-b border-line px-5 pb-3 pt-4 text-2xl">{title}</h2>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {actions && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{actions}</div>}
        </div>
      )}
    </dialog>
  )
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'ink' | 'signal' | 'outline' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  busy?: boolean
}

const VARIANTS = {
  ink: 'bg-ink text-paper hover:bg-ink-2',
  signal: 'bg-signal text-white hover:brightness-95',
  outline: 'border border-ink/25 bg-card text-ink hover:border-ink',
  ghost: 'text-ink-2 hover:bg-paper-2',
  danger: 'border border-bad/40 bg-card text-bad hover:bg-bad hover:text-white',
}
const SIZES = { sm: 'h-8 px-2.5 text-[13px]', md: 'h-10 px-4 text-sm', lg: 'h-14 px-6 text-base' }

export function Button({ variant = 'outline', size = 'md', busy, className = '', children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={`inline-flex select-none items-center justify-center gap-2 rounded-lg font-semibold transition-[background,border-color,transform,filter] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
    >
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  )
}
