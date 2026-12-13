import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import gsap from 'gsap';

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
  retry: <><path d="M4 12a8 8 0 1 0 2.6-5.9" /><path d="M4 4v5h5" /></>,
};

export function Icon({ name, size = 24, color = 'currentColor', weight = 1.9 }: { name: keyof typeof P | string; size?: number; color?: string; weight?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      {P[name]}
    </svg>
  );
}

const GIRL_BG = ['#F6E6DA', '#F3E3EE', '#EDE7F6', '#F7EBD3'];
const BOY_BG = ['#DDE8F0', '#DFEEE6', '#E6E9F5', '#E9EEDD'];
const hash = (s: string) => Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A simple face for each child: a girl or a boy, tinted by the child so the list is easy to scan. */
export function ChildFace({ id, sex, size = 44, plain = false }: { id: string; sex: 'F' | 'M'; size?: number; plain?: boolean }) {
  const h = hash(id);
  const bg = plain ? '#FFFFFF' : (sex === 'F' ? GIRL_BG : BOY_BG)[h % 4];
  const skin = ['#E9B990', '#DDA77B', '#F0C8A0'][h % 3];
  return (
    <svg role="img" aria-label={sex === 'F' ? 'लड़की' : 'लड़का'} viewBox="0 0 48 48" width={size} height={size} style={{ flex: 'none' }}>
      <circle cx="24" cy="24" r="24" fill={bg} />
      {sex === 'F' && <><circle cx="11" cy="20" r="6" fill="#2B2420" /><circle cx="37" cy="20" r="6" fill="#2B2420" /></>}
      <circle cx="24" cy="26" r="12" fill={skin} />
      {sex === 'F'
        ? <path d="M12 25a12 12 0 0 1 24 0c-4-5-8-6.5-12-6.5S16 20 12 25z" fill="#2B2420" />
        : <path d="M11.5 26c0-8 5.5-13 12.5-13s12.5 5 12.5 13c-2-4-4-6-6-7-4 2-11 2-13 1-3 1-5 3-6 6z" fill="#2B2420" />}
      <circle cx="20" cy="27.5" r="1.4" fill="#2B2420" /><circle cx="28" cy="27.5" r="1.4" fill="#2B2420" />
      <path d="M21 32c1.8 1.5 4.2 1.5 6 0" fill="none" stroke="#2B2420" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function WorkerFace({ size = 48 }: { size?: number }) {
  return (
    <span style={{ width: size, height: size, borderRadius: '50%', overflow: 'hidden', display: 'block', flex: 'none' }}>
      <svg aria-hidden="true" viewBox="0 0 48 48" width={size} height={size}>
        <circle cx="24" cy="24" r="24" fill="#E4E2F7" />
        <path d="M8 46c0-11 7-17 16-17s16 6 16 17z" fill="#4B45C6" />
        <circle cx="24" cy="21" r="10" fill="#E2AE84" />
        <path d="M13.5 22c0-7 4.5-11.5 10.5-11.5S34.5 15 34.5 22c-2.5-4-6-6-10.5-6s-8 2-10.5 6z" fill="#2B2420" />
        <circle cx="24" cy="17.8" r="1" fill="#C0392B" />
        <circle cx="20.5" cy="22.5" r="1.2" fill="#2B2420" /><circle cx="27.5" cy="22.5" r="1.2" fill="#2B2420" />
        <path d="M21.5 26.5c1.5 1.3 3.5 1.3 5 0" fill="none" stroke="#2B2420" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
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
