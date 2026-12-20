import React from 'react';
import { ToastProvider } from './components/Toast.jsx';
import { PosApp } from './components/PosApp.jsx';
import { CustomerOrderApp } from './pages/CustomerOrderApp.jsx';

export default function App() {
  const path = window.location.pathname || '/';
  const orderMatch = path.match(/^\/order\/([^/]+)\/?$/);

  return (
    <ToastProvider>
      {orderMatch ? (
        <CustomerOrderApp tableNumber={decodeURIComponent(orderMatch[1])} />
      ) : (
        <PosApp />
      )}
    </ToastProvider>
  );
}
