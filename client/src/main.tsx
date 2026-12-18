import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { loadAccount } from './net/account';
import { startChat } from './net/chat';
import { startFriends } from './net/friends';
import { startConnection } from './net/socket';
import { startSoundtrack } from './sound/soundtrack';

startFriends();
startChat();
void startConnection();
void loadAccount();
startSoundtrack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
