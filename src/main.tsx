import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './giao-dien/chung/bo-bao-ve-loi.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);



