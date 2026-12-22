import { useEffect, useState } from 'react';

// true when the CSS media query matches, e.g. useMediaQuery('(min-width: 1024px)').
export default function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    list.addEventListener('change', onChange);
    onChange();
    return () => list.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}
