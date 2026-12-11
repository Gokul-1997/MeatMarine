import { useId } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { kindVisual } from '@/constants/theme';

/**
 * Illustrated placeholder art, shown until real product photos are uploaded.
 * Every fish gets its own shape, colours and markings so customers can tell them apart at a glance.
 */

type Tail = 'fork' | 'deep' | 'crescent' | 'round' | 'truncate';
type Dorsal = 'spiny' | 'soft' | 'double' | 'sail';
type Pattern = 'none' | 'wavy' | 'bars' | 'lines' | 'band' | 'spots' | 'scales';

interface FishSpec {
  aspect: number; // body length ÷ body depth
  peak?: number; // where the body is deepest (0 = nose, 1 = tail)
  ped?: number; // tail-stem thickness relative to depth
  snout?: 'pointed' | 'normal' | 'blunt';
  back: string;
  mid: string;
  belly: string;
  fin: string;
  tail: Tail;
  dorsal: Dorsal;
  pattern?: Pattern;
  patternColor?: string;
  finlets?: boolean;
  eye?: number;
}

const SPECIES: [RegExp, FishSpec][] = [
  [/seer|vanjaram/, { aspect: 4.6, peak: 0.42, ped: 0.13, snout: 'pointed', back: '#2F4F69', mid: '#8CB1CC', belly: '#EEF4F8', fin: '#45667F', tail: 'deep', dorsal: 'double', pattern: 'wavy', patternColor: 'rgba(36,64,88,0.42)', finlets: true }],
  [/snapper|sankara/, { aspect: 2.5, peak: 0.4, ped: 0.24, back: '#B92F35', mid: '#E46166', belly: '#FAD3CD', fin: '#CF4449', tail: 'fork', dorsal: 'spiny' }],
  [/black-pomfret/, { aspect: 1.75, peak: 0.42, ped: 0.15, snout: 'blunt', back: '#3B434D', mid: '#626B76', belly: '#9EA6AF', fin: '#48505A', tail: 'deep', dorsal: 'sail' }],
  [/pomfret|vavval/, { aspect: 1.5, peak: 0.42, ped: 0.15, snout: 'blunt', back: '#A3AFBB', mid: '#D3DAE1', belly: '#F7F9FA', fin: '#AFBAC5', tail: 'deep', dorsal: 'sail' }],
  [/mackerel|ayila/, { aspect: 3.5, peak: 0.42, ped: 0.15, back: '#2B6A70', mid: '#7FB2A8', belly: '#F1F4E9', fin: '#D9B847', tail: 'fork', dorsal: 'double', pattern: 'lines', patternColor: 'rgba(20,56,58,0.55)', finlets: true }],
  [/sardine|mathi/, { aspect: 4.1, peak: 0.42, ped: 0.17, back: '#2D5D84', mid: '#9EC1D8', belly: '#F2F6F9', fin: '#7C9EB8', tail: 'fork', dorsal: 'soft', pattern: 'band', patternColor: 'rgba(214,176,74,0.6)' }],
  [/anchovy|nethili/, { aspect: 5.4, peak: 0.45, ped: 0.2, back: '#7A9FB5', mid: '#C9DCE6', belly: '#F5F8FA', fin: '#A5BFCE', tail: 'fork', dorsal: 'soft', pattern: 'band', patternColor: 'rgba(255,255,255,0.9)', eye: 1.35 }],
  [/barracuda|sheela/, { aspect: 6.4, peak: 0.5, ped: 0.3, snout: 'pointed', back: '#3D5364', mid: '#9CB0BE', belly: '#EEF2F5', fin: '#587083', tail: 'fork', dorsal: 'double', pattern: 'bars', patternColor: 'rgba(38,54,68,0.3)' }],
  [/tuna|soorai/, { aspect: 3.0, peak: 0.42, ped: 0.1, back: '#1C3450', mid: '#5B7DA1', belly: '#EAEFF4', fin: '#2C4866', tail: 'crescent', dorsal: 'double', pattern: 'spots', patternColor: 'rgba(28,52,80,0.55)', finlets: true }],
  [/emperor|vilai/, { aspect: 2.6, peak: 0.42, ped: 0.22, snout: 'pointed', back: '#77795B', mid: '#B6B49A', belly: '#F0EEE3', fin: '#C8645A', tail: 'fork', dorsal: 'spiny' }],
  [/trevally|paarai/, { aspect: 2.2, peak: 0.4, ped: 0.11, snout: 'blunt', back: '#5A7688', mid: '#B9CAD3', belly: '#F2F5F7', fin: '#E1B647', tail: 'deep', dorsal: 'double' }],
  [/rohu|kendai/, { aspect: 3.0, peak: 0.4, ped: 0.22, snout: 'blunt', back: '#6A5C51', mid: '#C59C8D', belly: '#F4E7DE', fin: '#CF7C69', tail: 'fork', dorsal: 'soft', pattern: 'scales', patternColor: 'rgba(90,60,45,0.25)' }],
  [/tilapia|jilebi/, { aspect: 2.3, peak: 0.42, ped: 0.24, back: '#525C61', mid: '#959EA2', belly: '#E5E8E6', fin: '#6C7579', tail: 'truncate', dorsal: 'spiny', pattern: 'bars', patternColor: 'rgba(40,46,50,0.22)' }],
];

const GENERIC: FishSpec = { aspect: 3.2, peak: 0.42, ped: 0.18, back: '#3D6A8E', mid: '#9EC0D8', belly: '#F2F6F9', fin: '#6F94B0', tail: 'fork', dorsal: 'soft' };
const DRIED = { back: '#7D5A35', mid: '#BE9C6C', belly: '#E8D5B1', fin: '#8F6E47' };

const EMOJI: [RegExp, string][] = [
  [/prawn-masala|pepper-fry/, '🍤'],
  [/crab|nandu/, '🦀'],
  [/squid|kanava/, '🦑'],
  [/lobster/, '🦞'],
  [/prawn|shrimp|eral/, '🦐'],
  [/country-chicken|nattu-kozhi/, '🐓'],
  [/chicken/, '🍗'],
  [/paya|trotter/, '🍲'],
  [/mutton-curry/, '🍖'],
  [/mutton|goat|keema/, '🥩'],
  [/egg/, '🥚'],
];

const f = (n: number) => Math.round(n * 10) / 10;

function fishShapes(spec: FishSpec) {
  const A = spec.aspect;
  const tailRatio = spec.tail === 'crescent' ? 0.27 : spec.tail === 'round' || spec.tail === 'truncate' ? 0.18 : 0.24;
  const finExtra = spec.dorsal === 'sail' ? 0.62 : 0.34;
  const L = Math.min(178 / (1 + tailRatio), (102 / (1 + finExtra)) * A);
  const h = L / (2 * A);
  const TW = L * tailRatio;
  const x0 = (200 - (L + TW)) / 2;
  const x1 = x0 + L;
  const cy = 60 + h * finExtra * 0.32;
  const p = spec.peak ?? 0.42;
  const ped = spec.ped ?? 0.2;
  const t = h * ped;
  const px = x0 + p * L;
  const X = (u: number) => x0 + u * L;
  // approximate upper outline, used to place fins on the back
  const profile = (u: number) =>
    u <= p ? Math.sqrt(Math.max(0, 1 - ((p - u) / p) ** 2)) : 1 - (1 - ped) * ((u - p) / (1 - p)) ** 1.6;
  const top = (u: number) => cy - h * profile(u);
  const bottom = (u: number) => cy + h * 0.96 * profile(u);

  const blunt = spec.snout === 'blunt';
  const pointed = spec.snout === 'pointed';
  const noseY = cy + h * 0.04;
  const body = [
    `M${f(x0)} ${f(noseY)}`,
    `C${f(x0 + (blunt ? 0.01 : pointed ? 0.1 : 0.05) * L)} ${f(cy - h * (blunt ? 0.82 : pointed ? 0.32 : 0.55))} ${f(px - 0.2 * L)} ${f(cy - h)} ${f(px)} ${f(cy - h)}`,
    `C${f(px + 0.28 * L)} ${f(cy - h)} ${f(x1 - 0.2 * L)} ${f(cy - t * 1.6)} ${f(x1)} ${f(cy - t)}`,
    `L${f(x1)} ${f(cy + t)}`,
    `C${f(x1 - 0.2 * L)} ${f(cy + t * 1.6)} ${f(px + 0.28 * L)} ${f(cy + h * 0.96)} ${f(px)} ${f(cy + h * 0.96)}`,
    `C${f(px - 0.22 * L)} ${f(cy + h * 0.96)} ${f(x0 + (blunt ? 0.02 : pointed ? 0.12 : 0.07) * L)} ${f(cy + h * (blunt ? 0.76 : pointed ? 0.3 : 0.5))} ${f(x0)} ${f(noseY)}`,
    'Z',
  ].join(' ');

  // tail fin
  const th = Math.min(h * (spec.tail === 'crescent' ? 1.2 : spec.tail === 'deep' ? 1.02 : 0.86), cy - 6);
  const bx = x1 - 0.05 * L;
  const tx = x1 + TW;
  let tail: string;
  if (spec.tail === 'round') {
    tail = `M${f(bx)} ${f(cy - t)} C${f(x1 + TW * 0.5)} ${f(cy - th)} ${f(tx)} ${f(cy - th * 0.7)} ${f(tx)} ${f(cy)} C${f(tx)} ${f(cy + th * 0.7)} ${f(x1 + TW * 0.5)} ${f(cy + th)} ${f(bx)} ${f(cy + t)} Z`;
  } else if (spec.tail === 'truncate') {
    tail = `M${f(bx)} ${f(cy - t)} L${f(tx - TW * 0.1)} ${f(cy - th)} Q${f(tx + TW * 0.08)} ${f(cy)} ${f(tx - TW * 0.1)} ${f(cy + th)} L${f(bx)} ${f(cy + t)} Z`;
  } else {
    const crescent = spec.tail === 'crescent';
    const nx = x1 + TW * (spec.tail === 'fork' ? 0.58 : spec.tail === 'deep' ? 0.42 : 0.3);
    const [ia, ib] = crescent ? [0.93, 0.74] : [0.86, 0.55];
    const [ic, id] = crescent ? [0.12, 0.32] : [0.06, 0.18];
    tail = [
      `M${f(bx)} ${f(cy - t)}`,
      `C${f(x1 + TW * 0.35)} ${f(cy - t - th * 0.15)} ${f(x1 + TW * 0.72)} ${f(cy - th * 0.8)} ${f(tx)} ${f(cy - th)}`,
      `C${f(x1 + TW * ia)} ${f(cy - th * ib)} ${f(nx + TW * ic)} ${f(cy - th * id)} ${f(nx)} ${f(cy)}`,
      `C${f(nx + TW * ic)} ${f(cy + th * id)} ${f(x1 + TW * ia)} ${f(cy + th * ib)} ${f(tx)} ${f(cy + th)}`,
      `C${f(x1 + TW * 0.72)} ${f(cy + th * 0.8)} ${f(x1 + TW * 0.35)} ${f(cy + t + th * 0.15)} ${f(bx)} ${f(cy + t)}`,
      'Z',
    ].join(' ');
  }

  // fins on the back and belly (drawn behind the body, so their base can sit inside it)
  const fins: string[] = [];
  const softFin = (ua: number, ub: number, height: number, up: boolean) => {
    const edge = up ? top : bottom;
    const dir = up ? -1 : 1;
    const base = cy + dir * h * 0.45;
    return `M${f(X(ua))} ${f(base)} L${f(X(ua + 0.01))} ${f(edge(ua + 0.01) + dir * height)} Q${f(X(ua + (ub - ua) * 0.45))} ${f(edge(ua + (ub - ua) * 0.45) + dir * height * 0.62)} ${f(X(ub))} ${f(edge(ub) - dir * 1.5)} L${f(X(ub))} ${f(base)} Z`;
  };
  const spinyFin = (ua: number, ub: number, height: number) => {
    const n = 5;
    const span = (ub - ua) * 0.62;
    let d = `M${f(X(ua))} ${f(cy - h * 0.45)}`;
    for (let i = 0; i <= n; i++) {
      const u = ua + (i / n) * span;
      d += ` L${f(X(u))} ${f(top(u) - height * (1 - i * 0.07))}`;
      if (i < n) {
        const um = u + span / n / 2;
        d += ` L${f(X(um))} ${f(top(um) - height * 0.58)}`;
      }
    }
    const ur = ua + span;
    d += ` Q${f(X(ur + (ub - ur) * 0.4))} ${f(top(ur) - height * 0.85)} ${f(X(ub))} ${f(top(ub) + 1.5)} L${f(X(ub))} ${f(cy - h * 0.45)} Z`;
    return d;
  };

  if (spec.dorsal === 'sail') {
    const fh = h * 0.95;
    fins.push(
      `M${f(X(0.32))} ${f(cy - h * 0.5)} C${f(X(0.36))} ${f(top(0.36) - fh)} ${f(X(0.42))} ${f(top(0.42) - fh * 1.05)} ${f(X(0.47))} ${f(top(0.47) - fh * 0.82)} C${f(X(0.56))} ${f(top(0.56) - fh * 0.32)} ${f(X(0.7))} ${f(top(0.7) - fh * 0.14)} ${f(X(0.84))} ${f(top(0.84) + 1)} L${f(X(0.84))} ${f(cy - h * 0.3)} Z`,
      `M${f(X(0.36))} ${f(cy + h * 0.5)} C${f(X(0.4))} ${f(bottom(0.4) + fh * 0.85)} ${f(X(0.46))} ${f(bottom(0.46) + fh * 0.9)} ${f(X(0.5))} ${f(bottom(0.5) + fh * 0.7)} C${f(X(0.58))} ${f(bottom(0.58) + fh * 0.28)} ${f(X(0.72))} ${f(bottom(0.72) + fh * 0.12)} ${f(X(0.84))} ${f(bottom(0.84) - 1)} L${f(X(0.84))} ${f(cy + h * 0.3)} Z`,
    );
  } else {
    if (spec.dorsal === 'spiny') fins.push(spinyFin(0.3, 0.8, h * 0.42));
    if (spec.dorsal === 'soft') fins.push(softFin(0.4, 0.58, h * 0.48, true));
    if (spec.dorsal === 'double') {
      fins.push(spinyFin(0.28, 0.47, h * 0.4));
      fins.push(softFin(0.56, 0.68, h * 0.38, true));
    }
    fins.push(softFin(0.6, 0.74, h * 0.3, false)); // anal fin
    fins.push(softFin(0.3, 0.38, h * 0.26, false)); // pelvic fin
  }
  if (spec.finlets) {
    for (let i = 0; i < 4; i++) {
      const u = 0.76 + i * 0.05;
      fins.push(`M${f(X(u))} ${f(top(u) + 1.5)} L${f(X(u + 0.03))} ${f(top(u + 0.03) - h * 0.14)} L${f(X(u + 0.04))} ${f(top(u + 0.04) + 1.5)} Z`);
      fins.push(`M${f(X(u))} ${f(bottom(u) - 1.5)} L${f(X(u + 0.03))} ${f(bottom(u + 0.03) + h * 0.12)} L${f(X(u + 0.04))} ${f(bottom(u + 0.04) - 1.5)} Z`);
    }
  }

  // markings (clipped to the body)
  const marks: { d: string; w: number }[] = [];
  const pc = spec.pattern ?? 'none';
  if (pc === 'wavy') {
    for (let i = 0; i < 9; i++) {
      const x = X(0.28 + i * 0.065);
      marks.push({ d: `M${f(x)} ${f(cy - h)} Q${f(x + 3)} ${f(cy - h * 0.62)} ${f(x)} ${f(cy - h * 0.28)} Q${f(x - 3)} ${f(cy + h * 0.02)} ${f(x)} ${f(cy + h * 0.22)}`, w: 2.2 });
    }
  } else if (pc === 'bars') {
    for (let i = 0; i < 7; i++) {
      const x = X(0.26 + i * 0.09);
      marks.push({ d: `M${f(x)} ${f(cy - h)} L${f(x + 1)} ${f(cy + h * 0.25)}`, w: Math.max(2.5, h * 0.16) });
    }
  } else if (pc === 'lines') {
    for (let k = 0; k < 3; k++) {
      const y = cy - h * (0.74 - k * 0.2);
      marks.push({ d: `M${f(X(0.2))} ${f(y)} Q${f(X(0.56))} ${f(y - h * 0.08)} ${f(X(0.98))} ${f(cy - t * (0.85 - k * 0.3))}`, w: 1.8 });
    }
  } else if (pc === 'band') {
    marks.push({ d: `M${f(X(0.14))} ${f(cy - h * 0.02)} Q${f(X(0.52))} ${f(cy - h * 0.1)} ${f(X(1))} ${f(cy - t * 0.1)}`, w: Math.max(2, h * 0.24) });
  } else if (pc === 'spots') {
    for (let i = 0; i < 4; i++) {
      const x = X(0.5 + i * 0.09);
      marks.push({ d: `M${f(x)} ${f(cy - h)} L${f(x + h * 0.35)} ${f(cy - h * 0.35)}`, w: 2 });
    }
  } else if (pc === 'scales') {
    const r = Math.max(3, h * 0.16);
    for (let row = 0; row < 6; row++) {
      const y = cy - h * 0.72 + row * h * 0.28;
      for (let col = 0; col < 9; col++) {
        const x = X(0.26 + col * 0.075) + (row % 2) * r * 0.9;
        marks.push({ d: `M${f(x - r)} ${f(y)} Q${f(x)} ${f(y + r * 0.95)} ${f(x + r)} ${f(y)}`, w: 1 });
      }
    }
  }
  const spots =
    pc === 'spots'
      ? [0, 1, 2, 3, 4].map((i) => ({ cx: X(0.27 + (i % 3) * 0.05), cy: cy + h * (0.22 + Math.floor(i / 3) * 0.2), r: Math.max(1.6, h * 0.07) }))
      : [];

  // face
  const eyeR = Math.min(9, Math.max(2.6, h * 0.15 * (spec.eye ?? 1)));
  const ex = x0 + Math.max(L * (pointed ? 0.1 : 0.075), h * 0.42);
  const ey = cy - h * 0.22;
  const gx = ex + eyeR * 1.7 + h * 0.18;
  const gill = `M${f(gx)} ${f(cy - h * 0.6)} Q${f(gx + h * 0.24)} ${f(cy)} ${f(gx)} ${f(cy + h * 0.58)}`;
  const pectoral = `M${f(gx + 2)} ${f(cy + h * 0.06)} Q${f(gx + h * 0.72)} ${f(cy + h * 0.02)} ${f(gx + h * 0.95)} ${f(cy + h * 0.34)} Q${f(gx + h * 0.45)} ${f(cy + h * 0.36)} ${f(gx + 2)} ${f(cy + h * 0.2)} Z`;
  const mouth = `M${f(x0 + 0.6)} ${f(noseY + h * 0.02)} Q${f(x0 + L * 0.03)} ${f(noseY + h * 0.07)} ${f(x0 + L * 0.05)} ${f(noseY + h * 0.01)}`;
  const lateral = `M${f(gx + h * 0.3)} ${f(cy - h * 0.3)} Q${f(X(0.6))} ${f(cy - h * 0.4)} ${f(X(0.98))} ${f(cy - t * 0.1)}`;

  const salt = [0.2, 0.35, 0.5, 0.62, 0.74].map((u, i) => ({ cx: X(u), cy: cy + (i % 2 ? -1 : 1) * h * 0.3 }));

  return { body, tail, fins, marks, spots, salt, gill, pectoral, mouth, lateral, eye: { x: ex, y: ey, r: eyeR }, highlight: { cx: X(0.42), cy: cy - h * 0.5, rx: L * 0.22, ry: h * 0.2 } };
}

function Fish({ spec, uid, dried }: { spec: FishSpec; uid: string; dried?: boolean }) {
  const s = dried ? { ...spec, ...DRIED, pattern: 'none' as Pattern, finlets: false } : spec;
  const g = fishShapes(s);
  return (
    <G>
      <Defs>
        <LinearGradient id={`b${uid}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={s.back} />
          <Stop offset="0.5" stopColor={s.mid} />
          <Stop offset="0.9" stopColor={s.belly} />
        </LinearGradient>
        <ClipPath id={`c${uid}`}>
          <Path d={g.body} />
        </ClipPath>
      </Defs>
      <Path d={g.tail} fill={s.fin} />
      {g.fins.map((d, i) => (
        <Path key={i} d={d} fill={s.fin} />
      ))}
      <Path d={g.body} fill={`url(#b${uid})`} stroke="rgba(0,0,0,0.12)" strokeWidth={0.8} />
      <G clipPath={`url(#c${uid})`}>
        {g.marks.map((m, i) => (
          <Path key={i} d={m.d} stroke={s.patternColor} strokeWidth={m.w} strokeLinecap="round" fill="none" />
        ))}
        {g.spots.map((sp, i) => (
          <Circle key={i} cx={sp.cx} cy={sp.cy} r={sp.r} fill={s.patternColor} />
        ))}
        <Path d={g.lateral} stroke="rgba(0,0,0,0.12)" strokeWidth={1.1} fill="none" />
        <Ellipse cx={g.highlight.cx} cy={g.highlight.cy} rx={g.highlight.rx} ry={g.highlight.ry} fill="#fff" opacity={0.2} />
        {dried && g.salt.map((sp, i) => <Circle key={i} cx={sp.cx} cy={sp.cy} r={1.3} fill="#fff" opacity={0.7} />)}
      </G>
      <Path d={g.gill} stroke="rgba(0,0,0,0.2)" strokeWidth={1.5} fill="none" strokeLinecap="round" />
      <Path d={g.pectoral} fill={s.fin} opacity={0.9} />
      <Path d={g.mouth} stroke="rgba(0,0,0,0.3)" strokeWidth={1.1} fill="none" strokeLinecap="round" />
      <Circle cx={g.eye.x} cy={g.eye.y} r={g.eye.r} fill={dried ? '#5A4128' : '#fff'} stroke="rgba(0,0,0,0.25)" strokeWidth={0.7} />
      {!dried && <Circle cx={g.eye.x + g.eye.r * 0.12} cy={g.eye.y} r={g.eye.r * 0.58} fill="#15181C" />}
      {!dried && <Circle cx={g.eye.x - g.eye.r * 0.12} cy={g.eye.y - g.eye.r * 0.25} r={g.eye.r * 0.2} fill="#fff" />}
    </G>
  );
}

/** Two marinated fish steaks with a lemon wedge – for ready-to-cook fish fry. */
function MasalaSteaks() {
  const steak = (cx: number, cy: number, s: number) => (
    <G>
      <Ellipse cx={cx} cy={cy} rx={34 * s} ry={26 * s} fill="#8C3F1C" />
      <Ellipse cx={cx} cy={cy - 1} rx={30 * s} ry={22.5 * s} fill="#DA6A2A" />
      <Ellipse cx={cx - 6 * s} cy={cy - 7 * s} rx={14 * s} ry={7 * s} fill="#F29A4A" opacity={0.6} />
      {[0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        return <Path key={i} d={`M${cx} ${cy - 1} L${cx + Math.cos(a) * 18 * s} ${cy - 1 + Math.sin(a) * 14 * s}`} stroke="#F6D7B0" strokeWidth={1.2} opacity={0.7} />;
      })}
      <Circle cx={cx} cy={cy - 1} r={4 * s} fill="#F7E8D2" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Circle key={i} cx={cx - 18 * s + (i * 7 % 30) * s} cy={cy - 8 * s + ((i * 11) % 16) * s} r={1.1 * s} fill="#7A2A10" opacity={0.6} />
      ))}
    </G>
  );
  return (
    <G>
      {steak(82, 66, 1)}
      {steak(122, 56, 0.9)}
      <Path d="M140 92 A18 18 0 0 1 176 92 Z" fill="#F6D43B" />
      <Path d="M143 92 A15 15 0 0 1 173 92 Z" fill="#FBEB8F" />
      {[0.25, 0.5, 0.75].map((u) => (
        <Path key={u} d={`M158 92 L${158 + Math.cos(Math.PI * (1 + u)) * 14} ${92 + Math.sin(Math.PI * (1 + u)) * 14}`} stroke="#F3D34C" strokeWidth={1.2} />
      ))}
      <Ellipse cx={58} cy={92} rx={9} ry={4} fill="#3E8E3A" transform="rotate(-25 58 92)" />
      <Ellipse cx={70} cy={96} rx={8} ry={3.5} fill="#2F7A2C" transform="rotate(15 70 96)" />
    </G>
  );
}

function speciesFor(slug: string) {
  return SPECIES.find(([re]) => re.test(slug))?.[1] ?? GENERIC;
}

/** Product photo, or the illustrated placeholder above. */
export function ProductArt({
  slug,
  kind,
  emojiSize = 44,
  style,
}: {
  slug: string | null | undefined;
  kind: string | null | undefined;
  emojiSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const k = kind ?? 'FISH';
  const s = slug ?? '';
  const visual = kindVisual[k] ?? kindVisual.FISH;
  const isFish = k === 'FISH' || k === 'DRY_FISH' || (k === 'READY_TO_COOK' && /fish-fry/.test(s));
  const emoji = EMOJI.find(([re]) => re.test(s))?.[1] ?? visual.emoji;

  return (
    <View style={[styles.box, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`bg${uid}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={visual.bg} />
            <Stop offset="1" stopColor={visual.bg2} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="200" height="120" fill={`url(#bg${uid})`} />
        {k === 'FISH' && (
          <G opacity={0.55}>
            <Circle cx={146} cy={16} r={4} fill="#fff" />
            <Circle cx={155} cy={27} r={2.5} fill="#fff" />
            <Circle cx={139} cy={28} r={1.8} fill="#fff" />
          </G>
        )}
      </Svg>
      {isFish ? (
        <Svg width="100%" height="100%" viewBox="0 0 200 120" style={StyleSheet.absoluteFill}>
          {k === 'READY_TO_COOK' ? (
            <MasalaSteaks />
          ) : k === 'DRY_FISH' && /nethili|anchovy/.test(s) ? (
            <G>
              <G transform="translate(6 -16) scale(0.82)">
                <Fish spec={speciesFor('anchovy')} uid={`${uid}a`} dried />
              </G>
              <G transform="translate(30 8) scale(0.82)">
                <Fish spec={speciesFor('anchovy')} uid={`${uid}b`} dried />
              </G>
              <G transform="translate(14 32) scale(0.82)">
                <Fish spec={speciesFor('anchovy')} uid={`${uid}c`} dried />
              </G>
            </G>
          ) : (
            <Fish spec={speciesFor(s)} uid={uid} dried={k === 'DRY_FISH'} />
          )}
        </Svg>
      ) : (
        <View style={[styles.plate, { width: emojiSize * 1.75, height: emojiSize * 1.75, borderRadius: emojiSize * 0.875 }]}>
          <Text style={{ fontSize: emojiSize }}>{emoji}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  plate: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
