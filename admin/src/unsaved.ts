import { useEffect, useRef } from 'react';
import { setLeaveGuard } from './router';

/**
 * While there are unsaved changes: asks before going to another page of the panel, and the browser asks before
 * the tab is closed or reloaded.
 */
export function useUnsavedGuard(dirty: boolean, message = 'You have changes that are not saved. Leave this page without saving?') {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    setLeaveGuard(() => !dirtyRef.current || window.confirm(message));
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [message]);
}
