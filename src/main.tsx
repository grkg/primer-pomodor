import React from 'react'
import ReactDOM from 'react-dom/client'
import { useEffect, useState } from 'react'
import { ThemeProvider } from '@primer/react-brand/esm'
import '@primer/react-brand/fonts/fonts.css'
import './styles.css'
import App from './App'

function Root() {
  const [colorMode, setColorMode] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('primer-pomodoro-color-mode') === 'dark' ? 'dark' : 'light',
  )

  useEffect(() => {
    localStorage.setItem('primer-pomodoro-color-mode', colorMode)
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      colorMode === 'dark' ? '#0d1210' : '#f2f5f3',
    )
  }, [colorMode])

  return (
    <ThemeProvider colorMode={colorMode}>
      <App colorMode={colorMode} onToggleColorMode={() => setColorMode((mode) => mode === 'light' ? 'dark' : 'light')} />
    </ThemeProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
)
