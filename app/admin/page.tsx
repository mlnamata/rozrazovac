import type { Metadata } from 'next'
import AdminPage from '@/components/admin/AdminPage'

export const metadata: Metadata = { title: 'Tymovka – organizátor', robots: { index: false } }

export default function Admin() {
  return <AdminPage />
}
