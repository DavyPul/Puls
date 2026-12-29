import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/dm-sans'
import '../ui/puls.css'
export const metadata: Metadata = {
  title: 'Puls',
  applicationName: 'Puls',
  appleWebApp: { title: 'Puls', capable: true, statusBarStyle: 'black-translucent' },
  description: 'Je persoonlijke overzicht van gezondheid, sport en herstel.',
  icons: { icon: '/favicon.svg?v=27', apple: '/cadans-192.png?v=27' },
}
export const viewport: Viewport = { themeColor: '#0a111f', width: 'device-width', initialScale: 1, viewportFit: 'cover' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl-BE" suppressHydrationWarning>
      <head><link rel="manifest" href="/cadans.webmanifest?v=27" crossOrigin="use-credentials" /></head>
      <body>{children}</body>
    </html>
  )
}
