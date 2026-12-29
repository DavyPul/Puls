import type { Metadata, Viewport } from 'next'
import { ThemeProvider } from 'next-themes'
import '@fontsource-variable/dm-sans'
import 'leaflet/dist/leaflet.css'
import './globals.css'
import './health.css'
import './condition.css'
import './activity-map.css'
import './puls12.css'
import './puls.css'
import './sleep-chart.css'
import './puls15.css'
import './route-player.css'
import './stadium.css'
import './puls19.css'
import './step-chart.css'
import './cycling-detail.css'
import './classic-lab.css'
export const metadata: Metadata = {
  title: 'Puls',
  applicationName: 'Puls',
  appleWebApp: { title: 'Puls', capable: true },
  description: 'Je persoonlijke overzicht van gezondheid, sport en herstel.',
  icons: { icon: '/favicon.svg?v=19', apple: '/cadans-192.png?v=19' },
}
export const viewport: Viewport = {
  themeColor: '#091215',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl-BE" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/cadans.webmanifest?v=19" crossOrigin="use-credentials" />
      </head>
      <body>
        <ThemeProvider
          attribute="data-theme"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="cadans-theme"
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
