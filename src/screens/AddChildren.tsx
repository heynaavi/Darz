// Settings → "Add children": she says (or types) many children at once, either names only or names with
// age, sex, weight and height. Darz reads the list into rows, says back what it found, and adds them on
// her "haan". Every row can be changed by touch before that; nothing is added without her yes or tap.
import { useEffect, useRef, useState } from 'react';
import { listen, speak, beep, canListen, newToken, live, cancelVoice, hush } from '../lib/speech';
import { parseUtterance } from '../lib/parse';
import { readList, already, ready, toChild, sexOf, type Row } from '../lib/children';
import { store, useStore } from '../lib/store';
import { fmt } from '../lib/numbers';
import { t, ageL } from '../lib/tx';
import type { Lang } from '../lib/lang';
import { ChildFace, Icon, Orb, useScreenIn } from '../ui/bits';
import type { Sink } from '../types';

type Mode = 'names' | 'details';
type Phase = 'speaking' | 'listening' | 'reading' | 'idle';

const list = (l: Lang, names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${l === 'en' ? 'and' : l === 'mr' ? 'आणि' : 'और'} ${names[names.length - 1]}`);

const SAY: Record<Lang, {
  prompt(m: Mode): string; found(n: number, names: string): string; added(n: number): string;
  needSex(names: string): string; none: string; fix: string; dupes(names: string): string;
}> = {
  hi: {
    prompt: (m) => m === 'names'
      ? 'बच्चों के नाम एक-एक करके बोलिए। जैसे: सुनीता, राजू, आरती। हो जाए तो रुक जाइए।'
      : 'हर बच्चे का नाम, उम्र, लड़का या लड़की, और पता हो तो वज़न और लंबाई बोलिए। जैसे: सुनीता, दो साल की लड़की, दस किलो, अस्सी सेंटीमीटर।',
    found: (n, names) => `${n === 1 ? 'एक बच्चा मिला' : `${n} बच्चे मिले`}: ${names}। जोड़ दूँ? हाँ कहिए, या और नाम बोलिए।`,
    added: (n) => `${n === 1 ? 'एक बच्चा जोड़ दिया' : `${n} बच्चे जोड़ दिए`}। अब ये आपकी सूची में हैं।`,
    needSex: (names) => `${names}: लड़का है या लड़की? छूकर चुनिए।`,
    none: 'कोई नया नाम नहीं मिला। फिर से बोलिए, या नीचे लिखिए।',
    fix: 'ठीक है। जो बदलना है, छूकर बदल दीजिए।',
    dupes: (names) => `${names} पहले से सूची में हैं।`,
  },
  mr: {
    prompt: (m) => m === 'names'
      ? 'मुलांची नावं एकेक करून सांगा. जसं: सुनीता, राजू, आरती. झालं की थांबा.'
      : 'प्रत्येक बाळाचं नाव, वय, मुलगा की मुलगी, आणि माहीत असेल तर वजन आणि उंची सांगा. जसं: सुनीता, दोन वर्षांची मुलगी, दहा किलो, ऐंशी सेंटीमीटर.',
    found: (n, names) => `${n} ${n === 1 ? 'बाळ सापडलं' : 'मुलं सापडली'}: ${names}. जोडू? हो म्हणा, किंवा आणखी नावं सांगा.`,
    added: (n) => `${n} ${n === 1 ? 'बाळ जोडलं' : 'मुलं जोडली'}. आता ती तुमच्या यादीत आहेत.`,
    needSex: (names) => `${names}: मुलगा की मुलगी? स्पर्श करून निवडा.`,
    none: 'नवीन नाव सापडलं नाही. पुन्हा सांगा, किंवा खाली लिहा.',
    fix: 'ठीक आहे. जे बदलायचं ते स्पर्श करून बदला.',
    dupes: (names) => `${names} आधीच यादीत आहेत.`,
  },
  en: {
    prompt: (m) => m === 'names'
      ? 'Say the children’s names, one after another. Like: Sunita, Raju, Aarti. Stop when you are done.'
      : 'For each child, say the name, age, boy or girl, and the weight and height if you know them. Like: Sunita, two-year-old girl, ten kilos, eighty centimetres.',
    found: (n, names) => `Found ${n} ${n === 1 ? 'child' : 'children'}: ${names}. Shall I add them? Say yes, or say more names.`,
    added: (n) => `Added ${n} ${n === 1 ? 'child' : 'children'}. They are on your list now.`,
    needSex: (names) => `${names}: boy or girl? Tap to choose.`,
    none: 'I found no new names. Say them again, or type below.',
    fix: 'All right. Tap anything you want to change.',
    dupes: (names) => `${names} ${names.includes(',') || names.includes(' and ') ? 'are' : 'is'} already on the list.`,
  },
};

export function AddChildren({ onBack, setSink }: { onBack(): void; setSink(s: Sink | null): void }) {
  const ref = useScreenIn<HTMLDivElement>();
  const s = useStore();
  const l = s.lang;
  const say = SAY[l];
  const [mode, setMode] = useState<Mode>('names');
  const [phase, setPhase] = useState<Phase>('idle');
  const [loud, setLoud] = useState(false);
  const [heard, setHeard] = useState('');
  const [rows, setRowsState] = useState<Row[]>([]);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);
  const rowsRef = useRef<Row[]>([]);
  const setRows = (r: Row[]) => { rowsRef.current = r; setRowsState(r); };
  const nameOf = (r: Row) => (l === 'en' ? r.nameEn : r.nameHi);
  const added = s.added || [];

  /** Ask, then listen once; whatever she says goes to `take`. */
  const ask = async (line: string, quiet: number, maxMs: number) => {
    const tk = newToken();
    setPhase('speaking');
    await speak(line);
    if (!live(tk)) return;
    if (!canListen() || !navigator.onLine) { setPhase('idle'); return; }
    beep('start');
    setPhase('listening');
    setHeard('');
    const r = await listen(setHeard, setLoud, maxMs, undefined, () => setPhase('reading'), quiet).done;
    if (!live(tk)) return;
    setPhase('idle');
    if (r.text.trim()) take(r.text);
  };

  /** Her words: a yes or no to the list read back, or more children. */
  const take = async (text: string) => {
    const p = parseUtterance(text);
    const have = rowsRef.current;
    if (p.cancel) { setPhase('idle'); return; }
    if (have.length && p.yes && !p.neg) return save();
    if (have.length && p.neg) { setPhase('speaking'); await speak(say.fix); setPhase('idle'); return; }
    setPhase('reading');
    setHeard(text);
    const tk = newToken();
    const { rows: got } = await readList(text);
    if (!live(tk)) return;
    const fresh = got.filter((r) => !already(r) && !have.some((h) => h.nameHi === r.nameHi || h.nameEn.toLowerCase() === r.nameEn.toLowerCase()));
    const dupes = got.filter((r) => already(r)).map(nameOf);
    const all = [...have, ...fresh];
    setRows(all);
    setSkipped(dupes);
    if (!fresh.length) { await speakThen((dupes.length ? say.dupes(list(l, dupes)) + ' ' : '') + say.none); return; }
    ask((dupes.length ? say.dupes(list(l, dupes)) + ' ' : '') + say.found(all.length, list(l, all.map(nameOf))), 1300, 12000);
  };

  const speakThen = async (line: string) => { setPhase('speaking'); await speak(line); setPhase('idle'); };

  const save = async () => {
    hush();
    const have = rowsRef.current;
    const missing = have.filter((r) => !r.sex);
    if (missing.length) {
      // Ask one child at a time, out loud: "Sonu: boy or girl?". A tap on the card answers too.
      const r = missing[0];
      const tk = newToken();
      setPhase('speaking');
      await speak(say.needSex(nameOf(r)));
      if (!live(tk)) return;
      if (!canListen() || !navigator.onLine) { setPhase('idle'); return; }
      beep('start');
      setPhase('listening');
      const heardSex = await listen(setHeard, setLoud, 8000, undefined, () => setPhase('reading')).done;
      if (!live(tk)) return;
      setPhase('idle');
      const sx = sexOf(heardSex.text);
      if (!sx) return;
      edit(r.key, { sex: sx, sexGuessed: false });
      return save();
    }
    const n = store.addChildren(have.filter((r) => ready(r) && !already(r)).map(toChild));
    setRows([]);
    setHeard('');
    setSkipped([]);
    setDone(n);
    beep('ok');
    await speakThen(say.added(n));
  };

  const start = () => { cancelVoice(); setDone(0); ask(say.prompt(mode), 2500, 60000); };

  // Voice first: on opening, Darz asks for the names straight away. Typed lines from the panel are read the same way.
  useEffect(() => {
    setSink((x) => { hush(); newToken(); take(x); });
    start();
    return () => { setSink(null); cancelVoice(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const edit = (k: string, change: Partial<Row>) => setRows(rowsRef.current.map((r) => (r.key === k ? { ...r, ...change } : r)));
  const num = (v: string) => { const x = parseFloat(v.replace(',', '.')); return Number.isFinite(x) ? x : undefined; };
  const readyCount = rows.filter((r) => ready(r) && !already(r)).length;
  const status = phase === 'speaking' ? t('सुनिए…') : phase === 'listening' ? t('सुन रही हूँ…') : phase === 'reading' ? t('समझ रही हूँ…') : '';

  return (
    <div className="screen" ref={ref} style={{ background: 'linear-gradient(180deg, #ECEBFA 0%, #F7F5F0 30%)' }}>
      <div className="pad" data-in style={{ paddingTop: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button className="round press" onClick={() => { cancelVoice(); onBack(); }} aria-label={t('वापस')}><Icon name="back" size={22} weight={2.4} /></button>
        <span>
          <span style={{ display: 'block', fontSize: 24, fontWeight: 800, lineHeight: 1.2 }}>{t('बच्चे जोड़ें')}</span>
          <span className="muted" style={{ fontSize: 15 }}>{t('एक साथ कई बच्चे, बोलकर या लिखकर')}</span>
        </span>
      </div>

      <div className="scroll" style={{ paddingBottom: 16 }}>
        <div className="pad" data-in style={{ marginTop: 16 }}>
          <div className="seg" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button aria-pressed={mode === 'names'} onClick={() => setMode('names')}>{t('सिर्फ़ नाम')}</button>
            <button aria-pressed={mode === 'details'} onClick={() => setMode('details')}>{t('नाम और जानकारी')}</button>
          </div>
          <p className="muted" style={{ fontSize: 15, marginTop: 8, lineHeight: 1.45 }}>
            {mode === 'names' ? t('जैसे: “सुनीता, राजू, आरती”') : t('जैसे: “सुनीता, 2 साल की लड़की, 10 किलो, 80 सेमी”')}
          </p>
        </div>

        {(status || heard) && (
          <div className="card" data-in style={{ margin: '12px 22px 0', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <Orb size={40} mode={phase === 'listening' ? 'listening' : phase === 'idle' ? 'idle' : 'busy'} loud={loud} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {status && <span className="label" style={{ display: 'block' }}>{status}</span>}
              {heard && <span style={{ display: 'block', fontSize: 16.5, fontWeight: 600, lineHeight: 1.4 }}>“{heard}”</span>}
            </span>
          </div>
        )}

        {skipped.length > 0 && (
          <div className="note pad" data-in style={{ margin: '12px 22px 0' }}>{skipped.join(', ')}: {t('पहले से सूची में हैं')}</div>
        )}

        {done > 0 && !rows.length && (
          <div className="note pad" data-in style={{ margin: '12px 22px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="check" size={18} color="#2E8B57" weight={3} />{done} {t('बच्चे जोड़ दिए')}
          </div>
        )}

        {rows.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="label">{t('जाँच लीजिए')} · {rows.length}</span>
            {rows.map((r) => {
              const dup = already(r);
              const showNums = mode === 'details' || r.weight !== undefined || r.height !== undefined || r.ageMonths !== undefined;
              return (
                <div key={r.key} className="card addrow" style={dup ? { opacity: 0.6 } : undefined}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {r.sex ? <ChildFace id={r.key} sex={r.sex} size={40} /> : <span className="facehole" aria-hidden="true">?</span>}
                    <input className="field" style={{ minHeight: 44, fontSize: 18, fontWeight: 700 }} value={nameOf(r)} aria-label={t('नाम')}
                      onChange={(e) => { const v = e.target.value; edit(r.key, l === 'en' ? { nameEn: v, ...(r.nameHi === r.nameEn ? { nameHi: v } : {}) } : { nameHi: v, ...(r.nameEn === r.nameHi ? { nameEn: v } : {}) }); }} />
                    <button className="round press" style={{ width: 40, height: 40 }} aria-label={t('हटाएँ')} onClick={() => setRows(rowsRef.current.filter((x) => x.key !== r.key))}><Icon name="x" size={16} weight={3} /></button>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div className="seg" style={{ gridTemplateColumns: '1fr 1fr', flex: '1 1 170px', outline: r.sex ? undefined : '2px solid #E0A23B', borderRadius: 16 }}>
                      <button aria-pressed={r.sex === 'F'} onClick={() => edit(r.key, { sex: 'F', sexGuessed: false })}>{t('लड़की')}</button>
                      <button aria-pressed={r.sex === 'M'} onClick={() => edit(r.key, { sex: 'M', sexGuessed: false })}>{t('लड़का')}</button>
                    </div>
                    {r.sexGuessed && <span className="pill" style={{ background: 'var(--soft)', padding: '2px 8px', fontSize: 12.5 }}>{t('नाम से अंदाज़ा')}</span>}
                  </div>
                  {showNums && (
                    <div className="mini">
                      <label>{t('उम्र')}<span><input inputMode="numeric" defaultValue={r.ageMonths !== undefined ? Math.floor(r.ageMonths / 12) : ''} onBlur={(e) => { const y = num(e.target.value); const m = (r.ageMonths ?? 0) % 12; edit(r.key, { ageMonths: y === undefined && !m ? undefined : Math.round((y ?? 0) * 12 + m) }); }} />{t('साल')}</span></label>
                      <label>&nbsp;<span><input inputMode="numeric" defaultValue={r.ageMonths !== undefined ? r.ageMonths % 12 : ''} onBlur={(e) => { const m = num(e.target.value); const y = Math.floor((r.ageMonths ?? 0) / 12); edit(r.key, { ageMonths: m === undefined && !y ? undefined : Math.round(y * 12 + (m ?? 0)) }); }} />{t('महीने')}</span></label>
                      <label>{t('वज़न')}<span><input inputMode="decimal" defaultValue={r.weight ?? ''} onBlur={(e) => { const v = num(e.target.value); edit(r.key, { weight: v !== undefined && v >= 1.5 && v <= 30 ? v : undefined }); }} />{t('किलो')}</span></label>
                      <label>{t('लंबाई')}<span><input inputMode="decimal" defaultValue={r.height ?? ''} onBlur={(e) => { const v = num(e.target.value); edit(r.key, { height: v !== undefined && v >= 40 && v <= 130 ? v : undefined }); }} />{t('सेमी')}</span></label>
                    </div>
                  )}
                  {dup && <span className="muted" style={{ fontSize: 14 }}>{t('पहले से सूची में है, फिर से नहीं जुड़ेगा')}</span>}
                </div>
              );
            })}
          </div>
        )}

        <div className="pad" data-in style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">{t('या लिखिए')}</span>
          <textarea className="field" rows={3} style={{ padding: '10px 14px', minHeight: 84, lineHeight: 1.45, resize: 'vertical' }} value={typed}
            placeholder={mode === 'names' ? t('एक लाइन में एक नाम') : t('एक लाइन में एक बच्चा: नाम, उम्र, लड़का/लड़की, वज़न, लंबाई')}
            onChange={(e) => setTyped(e.target.value)} />
          <button className="btn white" style={{ minHeight: 48, fontSize: 16.5 }} disabled={!typed.trim() || phase === 'reading'}
            onClick={() => { hush(); newToken(); const x = typed; setTyped(''); take(x); }}>{t('पढ़ें')}</button>
        </div>

        {added.length > 0 && (
          <div className="pad" data-in style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">{t('आपके जोड़े हुए बच्चे')} · {added.length}</span>
            {added.map((c) => (
              <div key={c.id} className="rowcard">
                <ChildFace id={c.id} sex={c.sex} size={36} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="name" style={{ display: 'block' }}>{l === 'en' ? c.nameEn : c.nameHi}</span>
                  <span className="sub" style={{ display: 'block' }}>
                    {[c.sex === 'F' ? t('लड़की') : t('लड़का'), ageL(c.ageMonths), c.last.weight !== undefined ? `${fmt(c.last.weight)} ${t('किलो')}` : '', c.last.height !== undefined ? `${fmt(c.last.height)} ${t('सेमी')}` : ''].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <button className="muted press" style={{ minHeight: 40, padding: '0 8px', fontSize: 14, fontWeight: 700 }}
                  onClick={() => { if (window.confirm(`${l === 'en' ? c.nameEn : c.nameHi}: ${t('सूची से हटा दें?')}`)) store.removeChild(c.id); }}>{t('हटाएँ')}</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="dock" data-in style={{ flexDirection: 'row', gap: 10, alignItems: 'stretch' }}>
        <button className="btn soft press" style={{ flex: '0 0 auto', minHeight: 58, padding: '0 18px', fontSize: 17 }} onClick={start} disabled={phase === 'listening'}>
          <Icon name="mic" size={20} weight={2.2} />{rows.length ? t('और बोलिए') : t('बोलिए')}
        </button>
        <button className="btn ink press" style={{ flex: 1, minHeight: 58, fontSize: 18, fontWeight: 800 }} disabled={!readyCount} onClick={save}>
          <Icon name="check" color="#fff" weight={3} />{t('जोड़ें')}{readyCount ? ` · ${readyCount}` : ''}
        </button>
      </div>
    </div>
  );
}
