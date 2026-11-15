import { useEffect } from 'react';
import { AddToastFn } from './useToasts';

export function useOnlineStatus(addToast: AddToastFn) {
  useEffect(() => {
    const handleOnline = () => {
      addToast('success', 'Back online', 'Internet connection restored.');
    };
    const handleOffline = () => {
      addToast(
        'warning',
        'Internet disconnected',
        'You are currently offline. Check your connection.'
      );
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [addToast]);
}
