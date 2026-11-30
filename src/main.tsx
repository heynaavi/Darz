import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-devanagari';
import './styles.css';
import App from './App';
import { startApp } from './lib/app';

startApp();

createRoot(document.getElementById('root')!).render(<App />);
