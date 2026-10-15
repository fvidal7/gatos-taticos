import { useLayoutEffect, useRef, useState } from 'react';

/** Tamanho (clientWidth/Height) de um elemento, atualizado por ResizeObserver. */
export function useElementSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** Só a largura — para quem dimensiona pela largura disponível. */
export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const [ref, size] = useElementSize<T>();
  return [ref, size.w];
}
