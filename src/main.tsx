import { createRoot } from 'react-dom/client'
import 'pdfjs-dist/web/pdf_viewer.css'
import './styles.css'
import { App } from './App'
import { initAppearance } from './appearance'

// Un archivo soltado fuera de donde se acepta no debe abrirse en la ventana (se perdería lo que
// hubiera sin guardar): quien lo acepta lo atiende antes.
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
}

// El tema se aplica antes de pintar para no ver un destello con los colores por defecto
// (con un límite: si tarda, se pinta igual).
void Promise.race([initAppearance().catch(() => {}), new Promise((r) => setTimeout(r, 400))]).then(() => {
  createRoot(document.getElementById('root')!).render(<App />)
})
