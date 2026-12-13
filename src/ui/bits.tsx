import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import gsap from 'gsap';
import { createAvatar } from '@dicebear/core';
import * as notionists from '@dicebear/notionists';
import type { Options } from '@dicebear/notionists';

export const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Every screen arrives the same way: content rises a little and fades in, one item after another. */
export function useScreenIn<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ctx = gsap.context(() => {
      const items = gsap.utils.toArray<HTMLElement>('[data-in]');
      if (reduceMotion()) gsap.from(items, { autoAlpha: 0, duration: 0.15 });
      else gsap.from(items, { y: 14, autoAlpha: 0, duration: 0.34, ease: 'power3.out', stagger: 0.045, clearProps: 'transform,opacity,visibility' });
    }, ref);
    return () => ctx.revert();
  }, []);
  return ref;
}

/** A small pop for something that has just been heard or confirmed. */
export function Pop({ show, children, style }: { show: boolean; children: ReactNode; style?: CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef(false);
  useLayoutEffect(() => {
    if (show && !was.current && ref.current && !reduceMotion()) {
      gsap.fromTo(ref.current, { scale: 0.2, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.26, ease: 'back.out(2.2)' });
    }
    was.current = show;
  }, [show]);
  return <span ref={ref} style={{ display: 'inline-flex', ...style }}>{show ? children : null}</span>;
}

const P: Record<string, ReactNode> = {
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v4" /></>,
  speaker: <><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  scale: <><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M7.5 11a4.5 4.5 0 0 1 9 0z" /><path d="M12 11l1.6-2.6" /></>,
  ruler: <><rect x="8" y="2" width="8" height="20" rx="2.5" /><path d="M8 7h3M8 12h4M8 17h3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  form: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="m9 14 2 2 4-4" /></>,
  phone: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="m9.5 12 2 2 3.5-4" /></>,
  call: <path d="M5 4h3.5l1.8 4.4-2.3 1.5a11 11 0 0 0 6.1 6.1l1.5-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z" />,
  list: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></>,
  keyboard: <><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" /></>,
  send: <path d="M5 12h14M13 6l6 6-6 6" />,
  up: <path d="M12 19V6M6 12l6-6 6 6" />,
  down: <path d="M12 5v13M6 12l6 6 6-6" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /></>,
  retry: <><path d="M4 12a8 8 0 1 0 2.6-5.9" /><path d="M4 4v5h5" /></>,
};

export function Icon({ name, size = 24, color = 'currentColor', weight = 1.9 }: { name: keyof typeof P | string; size?: number; color?: string; weight?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      {P[name]}
    </svg>
  );
}

// Faces are drawn on the phone from the child's id (DiceBear, the Notionists set by Zoish, CC0), so the same
// child always has the same face, nothing is fetched, and the list works with no signal.
const v = (n: number) => `variant${String(n).padStart(2, '0')}`;
const GIRL_HAIR = [2, 8, 10, 23, 28, 36, 39, 41, 45, 46, 47, 48, 57, 58, 59].map(v);
const BOY_HAIR = [1, 5, 6, 12, 13, 15, 16, 21, 25, 27, 30, 34, 35, 38, 49, 54, 55, 56].map(v);
const faces = new Map<string, string>();
function face(key: string, options: Partial<Options> & { seed: string }): string {
  let uri = faces.get(key);
  if (!uri) {
    uri = createAvatar(notionists, { beardProbability: 0, glassesProbability: 0, gestureProbability: 0, bodyIconProbability: 0, ...options } as never).toDataUri();
    faces.set(key, uri);
  }
  return uri;
}

/** A drawn face for each child: a girl's or a boy's hair, otherwise different for every child so the list is easy to scan. */
export function ChildFace({ id, sex, size = 44 }: { id: string; sex: 'F' | 'M'; size?: number; plain?: boolean }) {
  return (
    <span className="face" role="img" aria-label={sex === 'F' ? 'लड़की' : 'लड़का'} style={{ width: size, height: size }}>
      <img src={face(`${sex}${id}`, { seed: id, hair: (sex === 'F' ? GIRL_HAIR : BOY_HAIR) as Options['hair'] })} alt="" width={size} height={size} draggable={false} />
    </span>
  );
}

/** The worker herself. With wave, she greets: the one drawn figure on the opening screen. */
export function WorkerFace({ size = 48, wave = false }: { size?: number; wave?: boolean }) {
  return (
    <span className={'face' + (wave ? ' wave' : '')} aria-hidden="true" style={{ width: size, height: size }}>
      <img src={face(wave ? 'worker-wave' : 'worker', { seed: 'Sunita Devi', hair: [v(23)] as Options['hair'], ...(wave ? { gesture: ['waveLongArm'] as Options['gesture'], gestureProbability: 100 } : {}) })} alt="" width={size} height={size} draggable={false} />
    </span>
  );
}

/** The one branded element: the voice. Breathes when idle, rings and bars when it is listening. */
export function Orb({ size = 92, mode, loud = false }: { size?: number; mode: 'idle' | 'listening' | 'busy'; loud?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!ref.current || reduceMotion()) return;
    const tw = mode === 'idle'
      ? gsap.to(ref.current, { scale: 1.05, duration: 1.3, ease: 'sine.inOut', yoyo: true, repeat: -1 })
      : gsap.to(ref.current, { scale: loud ? 1.08 : 1, duration: 0.25, ease: 'power2.out' });
    return () => { tw.kill(); };
  }, [mode, loud]);
  const bars = [0.38, 0.76, 1, 0.62, 0.3];
  return (
    <span className="orb-wrap" style={{ width: size, height: size }}>
      {mode === 'listening' && <><i className="orb-ring" /><i className="orb-ring late" /></>}
      <span ref={ref} className="orb" style={{ width: size, height: size }}>
        {mode === 'listening'
          ? bars.map((b, i) => <i key={i} className={'orb-bar' + (loud ? ' loud' : '')} style={{ height: size * 0.5 * b, width: Math.max(3, size * 0.052), animationDelay: `${i * 0.13}s` }} />)
          : mode === 'busy'
            ? <i className="orb-dots"><b /><b /><b /></i>
            : <Icon name="mic" size={size * 0.44} color="#fff" weight={2} />}
      </span>
    </span>
  );
}
