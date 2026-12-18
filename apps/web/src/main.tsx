import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { getLang, setLang } from './i18n';
setLang(getLang()); // ajusta <html lang> e o título da aba
createRoot(document.getElementById('root')!).render(<App />);
