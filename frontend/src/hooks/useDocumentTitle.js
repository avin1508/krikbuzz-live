import { useEffect } from 'react';

// Sets the browser tab title; screen readers announce it on page change.
export default function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Krikbuzz Live` : 'Krikbuzz Live';
  }, [title]);
}
