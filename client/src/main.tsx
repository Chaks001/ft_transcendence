import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { startConnection } from './net/socket';
import { startSoundtrack } from './sound/soundtrack';

void startConnection();
startSoundtrack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
