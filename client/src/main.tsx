import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { legalPathOf } from './legal';
import { loadAccount } from './net/account';
import { startChat } from './net/chat';
import { startFriends } from './net/friends';
import { startConnection } from './net/socket';
import Legal from './screens/Legal';
import { startSoundtrack } from './sound/soundtrack';

const legalPath = legalPathOf(window.location.pathname);

// Une page légale est du texte seul : ni connexion au jeu, ni compte, ni musique.
if (!legalPath) {
  startFriends();
  startChat();
  void startConnection();
  void loadAccount();
  startSoundtrack();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legalPath ? <Legal path={legalPath} /> : <App />}
  </StrictMode>,
);
