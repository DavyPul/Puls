/** @jsxImportSource ./i18n */
'use client'

import { useEffect } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const light = theme === 'light'
  const label = light ? 'Donker thema inschakelen' : 'Licht thema inschakelen'

  useEffect(() => {
    const bar = document.querySelector('meta[name="theme-color"]')
    bar?.setAttribute('content', light ? '#f5f8f7' : '#091215')
  }, [light])

  return (
    <button
      type="button"
      className="themeToggle"
      aria-label={label}
      title={label}
      onClick={() => setTheme(light ? 'dark' : 'light')}
    >
      {light ? <Moon size={20} /> : <Sun size={21} />}
    </button>
  )
}

export function ThemeSelector() {
  const { theme, setTheme } = useTheme()
  return (
    <div className="control themeSelector">
      <span id="themeLabel">Thema</span>
      <div role="group" aria-labelledby="themeLabel" className="seg">
        {([['light', 'Licht', Sun], ['dark', 'Donker', Moon]] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            className={theme === id ? 'inline on' : 'inline'}
            type="button"
            aria-pressed={theme === id}
            onClick={() => setTheme(id)}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
