import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-5">
      <p className="eyebrow">404</p>
      <h1 className="display text-5xl">Tahle stránka neexistuje</h1>
      <Link href="/" className="font-semibold underline underline-offset-4">
        Zpět do hry
      </Link>
    </main>
  )
}
