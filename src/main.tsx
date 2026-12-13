import { createRoot } from 'react-dom/client';
import '@fontsource-variable/anek-devanagari';
import './styles.css';
import App from './App';
import { startApp } from './lib/app';
import { startPhoneLine } from './lib/phone';

startApp();

// What the server can do (natural voice, Deepgram) is known from the start, on every screen and every phone.
startPhoneLine();
createRoot(document.getElementById('root')!).render(<App />);
