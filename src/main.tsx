import { createRoot } from 'react-dom/client'
import './styles.css'
import { StoreProvider } from './lib/store'
import App from './App'
import './lib/backstack'
import './lib/native'

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
)
