import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

export default function useLinkedRequest(items, open, key = 'requestId') {
  const [params] = useSearchParams();
  const id = params.get(key);
  const lastOpened = useRef(null);

  useEffect(() => {
    if (!id) {
      lastOpened.current = null;
      return;
    }
    if (lastOpened.current === id) return;
    const item = items.find((value) => String(value.id ?? value._id) === id);
    if (item) {
      lastOpened.current = id;
      open(item);
    }
  }, [id, items, open]);
}
