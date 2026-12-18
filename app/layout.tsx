import type { Metadata, Viewport } from 'next'
import './globals.css'

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Tymovka',
  description: 'Naskenuj kód, zjisti svůj tým a najdi parťáky.',
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: 'Tymovka',
    description: 'Naskenuj kód, zjisti svůj tým a najdi parťáky.',
    images: ['/logo-512.png'],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f2eee5',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs">
      <body>{children}</body>
    </html>
  )
}
