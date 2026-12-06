'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from '@/components/ThemeProvider';

/* ══════════════════════════════════════════════════════════════════
 * 玄空风水 · 飞星排盘（/xuankong）
 * 确定性查表计算，不调任何外部 API。
 *
 * ── 计算规则（已核对）──────────────────────────────────────
 * 依据：沈竹礽《沈氏玄空学》、蒋大鸿《地理辨正》的飞星法；
 * 核对来源：FengShui.Tools 玄空飞星排盘页（二十四山三元龙阴阳表、
 * “顺逆取入中星的元旦本宫”）、加拿大國際風水命理研究中心
 * 〈玄空风水挨星下卦和替卦〉（八运坐午向子 worked example）、
 * 三元九运年份表（1864–2043）、紫白流年表（2024 三碧 / 2025
 * 二黑 / 2026 一白入中）。
 *
 * 1. 三元九运：1864 年起，每 20 年一运。
 *    一运 1864–1883、二运 1884–1903、三运 1904–1923、
 *    四运 1924–1943、五运 1944–1963、六运 1964–1983、
 *    七运 1984–2003、八运 2004–2023、九运 2024–2043。
 *    元运 = floor((建造年份 − 1864) / 20) + 1，当运星即元运数。
 *    年份以立春为界（立春前按上一年计），本页只收年份，
 *    故立春前后的边界年份请自行按上一年的盘看，见页底说明。
 * 2. 运盘：当运星入中宫，一律顺飞。
 *    顺飞轨迹（洛书）：中 → 乾(西北) → 兑(西) → 艮(东北)
 *    → 离(南) → 坎(北) → 坤(西南) → 震(东) → 巽(东南) → 中，
 *    星数沿轨迹每次 +1（9 后回 1）。
 * 3. 山盘：取运盘「坐山宫」之星入中；向盘：取运盘「向首宫」
 *    之星入中。入中星按顺/逆飞布九宫。
 * 4. 顺逆判定（沈氏口径，非本山阴阳直取）：
 *    看入中星的元旦本宫（洛书本宫：1 坎、2 坤、3 震、4 巽、
 *    6 乾、7 兑、8 艮、9 离），取该宫中与坐山/向首「同元龙」
 *    的那座山的阴阳——阳顺飞，阴逆飞。
 *    例：八运坐午向子，山星 3 入中，三碧本宫在震，震宫天元
 *    龙为卯（阴）→ 逆飞；向星 4 入中，四绿本宫在巽，巽宫
 *    天元龙为巽（阳）→ 顺飞。与公开 worked example 一致。
 * 5. 逢五入中：五黄没有元旦本宫，无法取同元龙之山，
 *    此时直接用本山（坐山/向首）自己的阴阳定顺逆；
 *    入中仍以 5 居中宫飞布，不做「五寄坤/艮」的替换。
 *    （另有一派主张五寄坤/艮，本页不采用，见页底口径说明。）
 * 6. 流年紫白：年星入中，一律顺飞。年星公式：入中星 =
 *    (11 − 年份 mod 9) mod 9，0 折回 9（即 1864 年一白入中，
 *    此后每年退一位，九年一轮）。验算：2024 三碧、2025 二黑、
 *    2026 一白、2027 九紫，与公开流年表一致。
 * 7. 兼向（替卦）：本页只收二十四山，不收度数，故一律按
 *    正向（下卦）排盘，兼向按正向处理，不起替卦。
 *    替卦需以罗盘实测度数（偏离山心超 4.5° 起替）为准。
 * 8. 旺衰（相对入住年份所定元运 P，循环取数）：
 *    当旺 = P；生气 = P+1；进气 = P+2；退气 = P−1；
 *    死气 = P−2；其余为煞气。五黄不当令时另标大煞。
 * 9. 局型：山星当旺星到坐、向星当旺星到向 → 旺山旺向；
 *    山星当旺星到向、向星当旺星到坐 → 上山下水；
 *    山向两星皆当旺星同会坐宫 → 双星会坐；
 *    皆当旺星同会向宫 → 双星会向。
 *    （验算：九运子山午向，山星 9 到坐、向星 9 到坐，
 *    为双星会坐；一运、九运本无旺山旺向局，与通说一致。）
 * ══════════════════════════════════════════════════════════ */

// ─── 九星 ────────────────────────────────────────────────
const STARS: Record<number, { name: string; element: string; nature: string }> = {
  1: { name: '一白', element: '水', nature: '贪狼 · 吉' },
  2: { name: '二黑', element: '土', nature: '巨门 · 病符' },
  3: { name: '三碧', element: '木', nature: '禄存 · 是非' },
  4: { name: '四绿', element: '木', nature: '文曲 · 文昌' },
  5: { name: '五黄', element: '土', nature: '廉贞 · 大煞' },
  6: { name: '六白', element: '金', nature: '武曲 · 吉' },
  7: { name: '七赤', element: '金', nature: '破军 · 口舌' },
  8: { name: '八白', element: '土', nature: '左辅 · 吉' },
  9: { name: '九紫', element: '火', nature: '右弼 · 吉' },
};

const PERIODS = [
  { period: 1, from: 1864, to: 1883, yuan: '上元' },
  { period: 2, from: 1884, to: 1903, yuan: '上元' },
  { period: 3, from: 1904, to: 1923, yuan: '上元' },
  { period: 4, from: 1924, to: 1943, yuan: '中元' },
  { period: 5, from: 1944, to: 1963, yuan: '中元' },
  { period: 6, from: 1964, to: 1983, yuan: '中元' },
  { period: 7, from: 1984, to: 2003, yuan: '下元' },
  { period: 8, from: 2004, to: 2023, yuan: '下元' },
  { period: 9, from: 2024, to: 2043, yuan: '下元' },
];

const MIN_YEAR = 1864;
const MAX_YEAR = 2043;

// ─── 九宫 ────────────────────────────────────────────────
// 数组顺序即顺飞轨迹：中 → 乾 → 兑 → 艮 → 离 → 坎 → 坤 → 震 → 巽
const PALACES = [
  { key: 'center', name: '中宫', gua: '中', dir: '中央' },
  { key: 'qian', name: '乾宫', gua: '乾', dir: '西北' },
  { key: 'dui', name: '兑宫', gua: '兑', dir: '正西' },
  { key: 'gen', name: '艮宫', gua: '艮', dir: '东北' },
  { key: 'li', name: '离宫', gua: '离', dir: '正南' },
  { key: 'kan', name: '坎宫', gua: '坎', dir: '正北' },
  { key: 'kun', name: '坤宫', gua: '坤', dir: '西南' },
  { key: 'zhen', name: '震宫', gua: '震', dir: '正东' },
  { key: 'xun', name: '巽宫', gua: '巽', dir: '东南' },
] as const;

type PalaceKey = (typeof PALACES)[number]['key'];

// 九宫格显示顺序（南在上，与传统九宫图一致）：
// 巽(东南) 离(南) 坤(西南) / 震(东) 中 兑(西) / 艮(东北) 坎(北) 乾(西北)
const GRID_ORDER: PalaceKey[] = ['xun', 'li', 'kun', 'zhen', 'center', 'dui', 'gen', 'kan', 'qian'];

const PALACE_INDEX: Record<PalaceKey, number> = {
  center: 0, qian: 1, dui: 2, gen: 3, li: 4, kan: 5, kun: 6, zhen: 7, xun: 8,
};

// 洛书元旦本宫：星数 → 宫位（五黄无本宫）
const STAR_HOME: Record<number, PalaceKey> = {
  1: 'kan', 2: 'kun', 3: 'zhen', 4: 'xun', 6: 'qian', 7: 'dui', 8: 'gen', 9: 'li',
};

// ─── 二十四山 ────────────────────────────────────────────
// 顺时针排列（壬起，子午卯酉等每山 15°）；对宫 = 序号 +12 mod 24。
// 三元龙与阴阳按沈氏口径：天元龙 乾坤艮巽阳、子午卯酉阴；
// 地元龙 甲庚壬丙阳、辰戌丑未阴；人元龙 寅申巳亥阳、癸丁乙辛阴。
type Dragon = '天' | '地' | '人';
interface Mountain {
  name: string;
  palace: PalaceKey;
  dir: string;
  dragon: Dragon;
  yinYang: '阳' | '阴';
}

const MOUNTAINS: Mountain[] = [
  { name: '壬', palace: 'kan', dir: '北', dragon: '地', yinYang: '阳' },
  { name: '子', palace: 'kan', dir: '北', dragon: '天', yinYang: '阴' },
  { name: '癸', palace: 'kan', dir: '北', dragon: '人', yinYang: '阴' },
  { name: '丑', palace: 'gen', dir: '东北', dragon: '地', yinYang: '阴' },
  { name: '艮', palace: 'gen', dir: '东北', dragon: '天', yinYang: '阳' },
  { name: '寅', palace: 'gen', dir: '东北', dragon: '人', yinYang: '阳' },
  { name: '甲', palace: 'zhen', dir: '东', dragon: '地', yinYang: '阳' },
  { name: '卯', palace: 'zhen', dir: '东', dragon: '天', yinYang: '阴' },
  { name: '乙', palace: 'zhen', dir: '东', dragon: '人', yinYang: '阴' },
  { name: '辰', palace: 'xun', dir: '东南', dragon: '地', yinYang: '阴' },
  { name: '巽', palace: 'xun', dir: '东南', dragon: '天', yinYang: '阳' },
  { name: '巳', palace: 'xun', dir: '东南', dragon: '人', yinYang: '阳' },
  { name: '丙', palace: 'li', dir: '南', dragon: '地', yinYang: '阳' },
  { name: '午', palace: 'li', dir: '南', dragon: '天', yinYang: '阴' },
  { name: '丁', palace: 'li', dir: '南', dragon: '人', yinYang: '阴' },
  { name: '未', palace: 'kun', dir: '西南', dragon: '地', yinYang: '阴' },
  { name: '坤', palace: 'kun', dir: '西南', dragon: '天', yinYang: '阳' },
  { name: '申', palace: 'kun', dir: '西南', dragon: '人', yinYang: '阳' },
  { name: '庚', palace: 'dui', dir: '西', dragon: '地', yinYang: '阳' },
  { name: '酉', palace: 'dui', dir: '西', dragon: '天', yinYang: '阴' },
  { name: '辛', palace: 'dui', dir: '西', dragon: '人', yinYang: '阴' },
  { name: '戌', palace: 'qian', dir: '西北', dragon: '地', yinYang: '阴' },
  { name: '乾', palace: 'qian', dir: '西北', dragon: '天', yinYang: '阳' },
  { name: '亥', palace: 'qian', dir: '西北', dragon: '人', yinYang: '阳' },
];

const MOUNTAIN_MAP: Record<string, Mountain> = Object.fromEntries(
  MOUNTAINS.map((m) => [m.name, m]),
);

// 每宫三山（按地、天、人元龙）
const PALACE_DRAGONS: Record<string, Record<Dragon, string>> = {
  kan: { 地: '壬', 天: '子', 人: '癸' },
  gen: { 地: '丑', 天: '艮', 人: '寅' },
  zhen: { 地: '甲', 天: '卯', 人: '乙' },
  xun: { 地: '辰', 天: '巽', 人: '巳' },
  li: { 地: '丙', 天: '午', 人: '丁' },
  kun: { 地: '未', 天: '坤', 人: '申' },
  dui: { 地: '庚', 天: '酉', 人: '辛' },
  qian: { 地: '戌', 天: '乾', 人: '亥' },
};

// ─── 飞星引擎 ────────────────────────────────────────────
const wrap9 = (n: number) => ((n - 1) % 9 + 9) % 9 + 1;

/** 以 centerStar 入中，沿洛书轨迹顺飞（forward）或逆飞，返回每宫星数（按 PALACES 顺序）。 */
function fly(centerStar: number, forward: boolean): number[] {
  const out = new Array<number>(9);
  for (let i = 0; i < 9; i++) {
    out[i] = wrap9(centerStar + (forward ? i : -i));
  }
  return out;
}

/**
 * 山星/向星顺逆判定（沈氏口径）：
 * 入中星为 5 时无元旦本宫，直接用本山阴阳；
 * 否则取入中星元旦本宫中与本山同元龙的那座山的阴阳，阳顺阴逆。
 */
function isForward(centerStar: number, mountain: Mountain): boolean {
  if (centerStar === 5) return mountain.yinYang === '阳';
  const homePalace = STAR_HOME[centerStar];
  const twinName = PALACE_DRAGONS[homePalace][mountain.dragon];
  return MOUNTAIN_MAP[twinName].yinYang === '阳';
}

function periodOfYear(year: number): number {
  return Math.floor((year - MIN_YEAR) / 20) + 1;
}

/** 流年紫白年星入中：(11 − 年份 mod 9) mod 9，0 折回 9。 */
function annualCenterStar(year: number): number {
  const c = (11 - (year % 9)) % 9;
  return c === 0 ? 9 : c;
}

/** 九星旺衰（相对元运 P）：当旺 / 生气 / 进气 / 退气 / 死气 / 煞气。 */
function wangShuai(star: number, period: number): string {
  const diff = (((star - period) % 9) + 9) % 9;
  if (diff === 0) return '当旺';
  if (diff === 1) return '生气';
  if (diff === 2) return '进气';
  if (diff === 8) return '退气';
  if (diff === 7) return '死气';
  return '煞气';
}

interface FlyingChart {
  sit: Mountain;
  facing: Mountain;
  buildYear: number;
  annualYear: number;
  period: number;
  periodInfo: (typeof PERIODS)[number];
  yun: number[]; // 运盘
  shan: number[]; // 山盘
  xiang: number[]; // 向盘
  annual: number[]; // 流年盘
  shanCenter: number;
  xiangCenter: number;
  shanForward: boolean;
  xiangForward: boolean;
  annualCenter: number;
  pattern: string;
  patternNote: string;
}

function buildChart(sitName: string, buildYear: number, annualYear: number): FlyingChart {
  const sit = MOUNTAIN_MAP[sitName];
  const sitIdx = MOUNTAINS.findIndex((m) => m.name === sitName);
  const facing = MOUNTAINS[(sitIdx + 12) % 24];
  const period = periodOfYear(buildYear);
  const periodInfo = PERIODS[period - 1];

  const yun = fly(period, true);

  const shanCenter = yun[PALACE_INDEX[sit.palace]];
  const shanForward = isForward(shanCenter, sit);
  const shan = fly(shanCenter, shanForward);

  const xiangCenter = yun[PALACE_INDEX[facing.palace]];
  const xiangForward = isForward(xiangCenter, facing);
  const xiang = fly(xiangCenter, xiangForward);

  const annualCenter = annualCenterStar(annualYear);
  const annual = fly(annualCenter, true);

  // 局型：只看当运星（period）在山向盘的落宫
  const sitPalace = PALACE_INDEX[sit.palace];
  const facingPalace = PALACE_INDEX[facing.palace];
  const shanAtSit = shan[sitPalace] === period;
  const shanAtFacing = shan[facingPalace] === period;
  const xiangAtSit = xiang[sitPalace] === period;
  const xiangAtFacing = xiang[facingPalace] === period;

  let pattern = '平局';
  let patternNote = '当运星未同时到山到向，丁财之气平常，宜结合峦头（山水形势）再断。';
  if (shanAtSit && xiangAtFacing) {
    pattern = '旺山旺向';
    patternNote = '当运旺星到山又到向，丁财两旺，为玄空上格。';
  } else if (shanAtFacing && xiangAtSit) {
    pattern = '上山下水';
    patternNote = '当运旺星山星到向、向星到山，丁财皆损，宜静守、慎动土。';
  } else if (shanAtSit && xiangAtSit) {
    pattern = '双星会坐';
    patternNote = '山向两旺星同会坐宫，旺丁；财运看向星落宫，需水路配合。';
  } else if (shanAtFacing && xiangAtFacing) {
    pattern = '双星会向';
    patternNote = '山向两旺星同会向宫，旺财；人丁看山星落宫，需山势配合。';
  }

  return {
    sit, facing, buildYear, annualYear, period, periodInfo,
    yun, shan, xiang, annual,
    shanCenter, xiangCenter, shanForward, xiangForward, annualCenter,
    pattern, patternNote,
  };
}

/** 单宫吉凶提示（只作入门参考，不展开断语）。 */
function palaceTip(shan: number, xiang: number, annual: number, period: number): string {
  const ws = wangShuai(shan, period);
  const wx = wangShuai(xiang, period);
  if (shan === 5 || xiang === 5) return '五黄到此宫，宜静不宜动，忌动土、忌红明火。';
  if (annual === 5) return '流年五黄到此，全年忌动土装修，宜静。';
  if (annual === 2) return '流年二黑病符到此，宜干燥通风，忌潮湿堆杂。';
  if ((ws === '当旺' || ws === '生气') && (wx === '当旺' || wx === '生气')) return '山向皆旺，丁财两旺之方。';
  if (ws === '当旺' && wx === '当旺') return '山向皆旺，丁财两旺之方。';
  if (ws === '当旺') return '山星当旺，利人丁健康，宜见山、宜静。';
  if (wx === '当旺') return '向星当旺，利财运事业，宜见水、宜动。';
  if (ws === '生气' || wx === '生气') return '有生气星，宜用宜亮，渐旺之方。';
  if ((ws === '退气' || ws === '死气') && (wx === '退气' || wx === '死气')) return '山向皆退，气已衰，宜静守。';
  if (annual === 9 || annual === 1 || annual === 8 || annual === 6) return '流年吉星到此，宜用宜亮。';
  return '平气之方，顺势而用。';
}

// 旺衰配色
const WS_COLOR: Record<string, string> = {
  '当旺': '#b45309',
  '生气': '#2d7a4a',
  '进气': '#1a56a8',
  '退气': '#6b7280',
  '死气': '#6b7280',
  '煞气': '#a83228',
};

export default function XuankongPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [sit, setSit] = useState('');
  const [buildYear, setBuildYear] = useState('2024');
  const [annualYear, setAnnualYear] = useState('2026');
  const [error, setError] = useState<string | null>(null);
  const [chart, setChart] = useState<FlyingChart | null>(null);

  // 首次进入即按默认年份排一个示例盘（坐向仍需用户选择）
  useEffect(() => {
    setChart(buildChart('子', 2024, 2026));
    setSit('子');
    // 只在挂载时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runChart = () => {
    setError(null);
    if (!sit) {
      setError('请选择房屋坐向（坐山）。');
      return;
    }
    const by = Number(buildYear);
    const ay = Number(annualYear);
    if (!Number.isInteger(by) || by < MIN_YEAR || by > MAX_YEAR) {
      setError(`入住 / 建造年份须在 ${MIN_YEAR}–${MAX_YEAR} 之间（三元九运起止年）。`);
      return;
    }
    if (!Number.isInteger(ay) || ay < MIN_YEAR || ay > MAX_YEAR) {
      setError(`流年须在 ${MIN_YEAR}–${MAX_YEAR} 之间。`);
      return;
    }
    setChart(buildChart(sit, by, ay));
  };

  const cardStyle = {
    background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.9)',
    border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(200,160,60,0.2)'}`,
    borderRadius: '16px',
    padding: '24px',
  };

  const labelStyle = {
    fontSize: '10px', letterSpacing: '0.4em', color: 'var(--ac)', opacity: 0.7,
    marginBottom: '16px', display: 'block',
  };

  const fieldLabel: React.CSSProperties = {
    display: 'block', fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px',
  };

  const sitMountain = sit ? MOUNTAIN_MAP[sit] : null;
  const facingMountain = sitMountain
    ? MOUNTAINS[(MOUNTAINS.findIndex((m) => m.name === sit) + 12) % 24]
    : null;

  // 流年五黄、二黑方位
  const annualFive = chart ? PALACES[chart.annual.indexOf(5)] : null;
  const annualTwo = chart ? PALACES[chart.annual.indexOf(2)] : null;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-0)' }}>
      {/* 顶栏 */}
      <header style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: isDark ? 'rgba(2,8,16,0.88)' : 'rgba(250,245,235,0.92)',
        backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--bdr)',
        display: 'flex', alignItems: 'center', padding: '0 24px', height: '52px', gap: '16px',
      }}>
        <button
          onClick={() => router.push('/')}
          style={{
            display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px',
            color: 'var(--tx-3)', background: 'none', border: 'none', cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: '16px' }}>‹</span>
          <span>返回</span>
        </button>
        <div style={{ width: '1px', height: '20px', background: 'var(--bdr-med)' }} />
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>玄空飞星</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>三元九运 · 山向飞星 · 流年紫白</span>
      </header>

      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>✦</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            玄空风水飞星排盘
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入房屋坐向与建造年份，排出运盘、山盘、向盘与流年紫白盘
          </p>
        </div>

        {/* 表单 */}
        <div style={{ ...cardStyle, marginBottom: '20px' }}>
          <span style={labelStyle}>排盘信息</span>
          <div className="xuankong-form">
            <div>
              <label style={fieldLabel} htmlFor="sit">房屋坐向 · 坐山（向首为对宫，自动得出）</label>
              <select
                id="sit"
                value={sit}
                onChange={(e) => setSit(e.target.value)}
                className="input-base"
                style={{ fontSize: '14px' }}
              >
                <option value="">请选择坐山…</option>
                {MOUNTAINS.map((m) => {
                  const facing = MOUNTAINS[(MOUNTAINS.findIndex((x) => x.name === m.name) + 12) % 24];
                  return (
                    <option key={m.name} value={m.name}>
                      {m.name}山{facing.name}向 · 坐{m.dir}
                    </option>
                  );
                })}
              </select>
              <div style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '6px', lineHeight: 1.6 }}>
                {sitMountain && facingMountain
                  ? `${sitMountain.name}山：${sitMountain.dragon}元龙 · ${sitMountain.yinYang} · ${PALACES[PALACE_INDEX[sitMountain.palace]].name}（${sitMountain.dir}）；向首 ${facingMountain.name}（${facingMountain.dragon}元龙 · ${facingMountain.yinYang}）`
                  : '坐山决定山星，向首（坐山对宫）决定向星。'}
              </div>
            </div>
            <div>
              <label style={fieldLabel} htmlFor="buildYear">入住 / 建造年份（定元运）</label>
              <input
                id="buildYear"
                type="number"
                value={buildYear}
                onChange={(e) => setBuildYear(e.target.value)}
                placeholder="如 2024"
                min={MIN_YEAR}
                max={MAX_YEAR}
                className="input-base"
                style={{ fontSize: '14px' }}
              />
              <div style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '6px' }}>
                范围 {MIN_YEAR}–{MAX_YEAR}；2024 年起为下元九运。
              </div>
            </div>
            <div>
              <label style={fieldLabel} htmlFor="annualYear">流年（紫白年星）</label>
              <input
                id="annualYear"
                type="number"
                value={annualYear}
                onChange={(e) => setAnnualYear(e.target.value)}
                placeholder="如 2026"
                min={MIN_YEAR}
                max={MAX_YEAR}
                className="input-base"
                style={{ fontSize: '14px' }}
              />
              <div style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '6px' }}>
                默认 2026（一白入中）；范围 {MIN_YEAR}–{MAX_YEAR}。
              </div>
            </div>
          </div>

          {error && (
            <div style={{ marginTop: '16px', fontSize: '13px', color: '#dc2626' }}>{error}</div>
          )}

          <div style={{ marginTop: '20px', textAlign: 'center' }}>
            <button
              onClick={runChart}
              style={{
                padding: '14px 40px', borderRadius: 'var(--r-pill)', border: 'none',
                background: 'linear-gradient(135deg, #9a6210, #c88020)',
                color: '#fff8e8', fontSize: '14px', fontWeight: 600,
                letterSpacing: '0.15em', cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
              }}
            >
              排出飞星盘
            </button>
          </div>
        </div>

        {/* 结果 */}
        {chart && (
          <>
            {/* 概要 */}
            <div style={{ ...cardStyle, marginBottom: '20px' }}>
              <span style={labelStyle}>本盘概要</span>
              <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--tx-0)', marginBottom: '6px' }}>
                {chart.sit.name}山{chart.facing.name}向 · {chart.periodInfo.yuan}{chart.period}运（{chart.periodInfo.from}–{chart.periodInfo.to}）
              </div>
              <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.8, marginBottom: '16px' }}>
                运星 {STARS[chart.period].name}{STARS[chart.period].nature.split(' · ')[0]}入中顺飞；
                山星 {chart.shanCenter} 入中{chart.shanForward ? '顺飞' : '逆飞'}，
                向星 {chart.xiangCenter} 入中{chart.xiangForward ? '顺飞' : '逆飞'}；
                {chart.annualYear} 年{STARS[chart.annualCenter].name}入中顺飞。
              </div>
              <div className="xuankong-summary">
                {[
                  { label: '当运旺星', value: `${STARS[chart.period].name} · ${STARS[chart.period].nature}`, sub: '当旺' },
                  { label: '生气星', value: `${STARS[wrap9(chart.period + 1)].name} · ${STARS[wrap9(chart.period + 1)].nature}`, sub: '下一运当旺' },
                  { label: '退气星', value: `${STARS[wrap9(chart.period - 1)].name} · ${STARS[wrap9(chart.period - 1)].nature}`, sub: '上一运之星' },
                  { label: '局型', value: chart.pattern, sub: chart.patternNote },
                ].map((item) => (
                  <div key={item.label} style={{
                    border: '1px solid var(--bdr)', borderRadius: '12px',
                    padding: '14px 16px', background: 'var(--bg-card)',
                  }}>
                    <div style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)', marginBottom: '6px' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--tx-0)' }}>{item.value}</div>
                    <div style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '4px', lineHeight: 1.6 }}>{item.sub}</div>
                  </div>
                ))}
              </div>
              {annualFive && annualTwo && (
                <div style={{ fontSize: '13px', color: 'var(--tx-2)', marginTop: '16px', lineHeight: 1.8 }}>
                  {chart.annualYear} 年流年：五黄在{annualFive.name}（{annualFive.dir}），二黑在{annualTwo.name}（{annualTwo.dir}），两方宜静不宜动、忌动土。
                </div>
              )}
            </div>

            {/* 九宫格 */}
            <div style={{ ...cardStyle, marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                <span style={{ color: 'var(--ac)', opacity: 0.6 }}>◉</span>
                <span style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)' }}>九宫飞星盘 · FLYING STARS</span>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--tx-3)', marginBottom: '18px', lineHeight: 1.7 }}>
                每宫左为山星（主 人丁健康）、右为向星（主 财运事业）；下方小字为运星与流年星。金色边框为当旺星到此宫。
              </div>
              <div className="xuankong-grid">
                {GRID_ORDER.map((key) => {
                  const idx = PALACE_INDEX[key];
                  const palace = PALACES[idx];
                  const shan = chart.shan[idx];
                  const xiang = chart.xiang[idx];
                  const yun = chart.yun[idx];
                  const ann = chart.annual[idx];
                  const isSit = chart.sit.palace === key;
                  const isFacing = chart.facing.palace === key;
                  const hot = shan === chart.period || xiang === chart.period;
                  const tip = palaceTip(shan, xiang, ann, chart.period);
                  return (
                    <div key={key} style={{
                      border: `1px solid ${hot ? 'var(--ac-bdr)' : 'var(--bdr)'}`,
                      borderRadius: '12px',
                      padding: '12px 12px 10px',
                      background: hot ? 'var(--ac-bg)' : 'var(--bg-card)',
                      boxShadow: hot ? '0 0 0 1px var(--ac-bdr)' : 'none',
                      minHeight: '148px',
                      display: 'flex', flexDirection: 'column',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--tx-0)' }}>
                          {palace.name} · {palace.dir}
                        </span>
                        <span style={{ display: 'flex', gap: '4px' }}>
                          {isSit && (
                            <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '999px', background: 'var(--ac-bg)', color: 'var(--ac)', border: '1px solid var(--ac-bdr)' }}>坐</span>
                          )}
                          {isFacing && (
                            <span style={{ fontSize: '10px', padding: '1px 6px', borderRadius: '999px', background: 'var(--ac-bg)', color: 'var(--ac)', border: '1px solid var(--ac-bdr)' }}>向</span>
                          )}
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', flex: 1 }}>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '10px', color: 'var(--tx-3)', letterSpacing: '0.2em' }}>山星</div>
                          <div style={{ fontSize: '26px', fontWeight: 700, lineHeight: 1.2, color: shan === 5 ? '#a83228' : WS_COLOR[wangShuai(shan, chart.period)] }}>
                            {shan}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--tx-2)' }}>
                            {STARS[shan].name} · {wangShuai(shan, chart.period)}
                          </div>
                        </div>
                        <div style={{ textAlign: 'center', borderLeft: '1px solid var(--bdr)' }}>
                          <div style={{ fontSize: '10px', color: 'var(--tx-3)', letterSpacing: '0.2em' }}>向星</div>
                          <div style={{ fontSize: '26px', fontWeight: 700, lineHeight: 1.2, color: xiang === 5 ? '#a83228' : WS_COLOR[wangShuai(xiang, chart.period)] }}>
                            {xiang}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--tx-2)' }}>
                            {STARS[xiang].name} · {wangShuai(xiang, chart.period)}
                          </div>
                        </div>
                      </div>
                      <div style={{
                        borderTop: '1px solid var(--bdr)', marginTop: '8px', paddingTop: '6px',
                        fontSize: '11px', color: 'var(--tx-3)', textAlign: 'center',
                      }}>
                        运星 {yun}（{STARS[yun].name}） · 流年 {ann}（{STARS[ann].name}）
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--tx-2)', lineHeight: 1.6, marginTop: '6px' }}>
                        {tip}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 口径与说明 */}
            <div style={{ ...cardStyle }}>
              <span style={labelStyle}>口径与说明</span>
              <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.9 }}>
                <p style={{ margin: '0 0 8px' }}>
                  按沈氏玄空学下卦口径排盘：兼向按正向处理（不替卦）；五黄入中不寄宫，直接以本山阴阳定顺逆；山向星顺逆取入中星元旦本宫同元龙之山的阴阳。
                </p>
                <p style={{ margin: '0 0 8px' }}>
                  年份以立春为界：立春（约 2 月 4 日）之前，按上一年的元运与流年盘看。九星旺衰按入住年份所定元运计：当旺为本运星，生气为下一运星，进气为下二运星，退气为上一运星，死气为上二运星，其余为煞气。
                </p>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--tx-3)' }}>
                  本页为传统术数排盘工具，仅供文化参考，不构成任何决策依据；实际堪舆须结合峦头形势与罗盘实测。
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      <style>{`
        .xuankong-form {
          display: grid;
          grid-template-columns: 1.2fr 1fr 1fr;
          gap: 20px;
        }
        .xuankong-summary {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 12px;
        }
        .xuankong-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }
        @media (max-width: 860px) {
          .xuankong-form { grid-template-columns: 1fr; }
          .xuankong-summary { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 680px) {
          .xuankong-grid { grid-template-columns: 1fr; }
          .xuankong-summary { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
