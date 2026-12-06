'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from '@/components/ThemeProvider';

// ─── 与 taibu-core .d.ts 对齐的最小响应类型 ───────────────
interface HiddenStem {
  stem: string;
  qiType: '本气' | '中气' | '余气';
  tenGod: string;
}
interface Pillar {
  stem: string;
  branch: string;
  tenGod?: string;
  hiddenStems: HiddenStem[];
  naYin?: string;
  diShi?: string;
  shenSha: string[];
  kongWang: { isKong: boolean };
}
interface BaziChart {
  gender: 'male' | 'female';
  dayMaster: string;
  kongWang: { xun: string; kongZhi: [string, string] };
  fourPillars: { year: Pillar; month: Pillar; day: Pillar; hour?: Pillar };
  birthTimeUnknown?: true;
  relations: Array<{ type: string; pillars: string[]; description: string }>;
  taiYuan?: string;
  mingGong?: string;
}
interface Liunian {
  year: number;
  age: number;
  ganZhi: string;
  gan: string;
  zhi: string;
  tenGod: string;
  nayin: string;
  hiddenStems: HiddenStem[];
  diShi: string;
  shenSha: string[];
  taiSui: string[];
}
interface DayunStep {
  startYear: number;
  startAge: number;
  ganZhi: string;
  stem: string;
  branch: string;
  tenGod: string;
  branchTenGod: string;
  hiddenStems: HiddenStem[];
  naYin: string;
  diShi: string;
  shenSha: string[];
  liunianList: Liunian[];
}
interface Dayun {
  startAge: number;
  startAgeDetail: string;
  startRange?: { latestStartSolar: string; latestStartAgeDetail: string; yearShift: 0 | 1 };
  direction?: 'forward' | 'backward';
  list: DayunStep[];
}
interface Wuxing {
  dayMaster: { stem: string; element: string };
  missingElements: string[];
  monthCommand: {
    branch: string;
    element: string;
    states: Record<string, string>;
    dayMasterState: string;
    hiddenStems: Array<{ stem: string; qiType: string; revealedIn: string[] }>;
  };
  birthTimeUnknown?: true;
  stemRoots?: Array<{ label: string; stem: string; element: string; roots: Array<{ type: string; hidden: string; result: string; description: string }> }>;
}
interface BaziResult {
  chart: BaziChart;
  dayun: Dayun;
  wuxing: Wuxing;
}

// ─── 干支 → 五行（用于五行个数统计）──────────────────────
const STEM_ELEMENT: Record<string, string> = {
  甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土',
  庚: '金', 辛: '金', 壬: '水', 癸: '水',
};
const BRANCH_ELEMENT: Record<string, string> = {
  子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火',
  午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水',
};
const ELEMENTS = ['木', '火', '土', '金', '水'] as const;
const ELEMENT_COLOR: Record<string, string> = {
  木: '#2d7a4a', 火: '#c2452d', 土: '#8a7018', 金: '#8a8f98', 水: '#1a56a8',
};

const PILLAR_ORDER = [
  { key: 'year', label: '年柱' },
  { key: 'month', label: '月柱' },
  { key: 'day', label: '日柱' },
  { key: 'hour', label: '时柱' },
] as const;

const YEARS = Array.from({ length: 2100 - 1900 + 1 }, (_, i) => 1900 + i).reverse();
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export default function BaziPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // ─── 表单 ───────────────────────────────────────────────
  const [year, setYear] = useState(1990);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [hour, setHour] = useState<string>(''); // '' = 时辰未知
  const [minute, setMinute] = useState(0);
  const [gender, setGender] = useState<'male' | 'female'>('male');

  // ─── 结果 ───────────────────────────────────────────────
  const [result, setResult] = useState<BaziResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayun, setSelectedDayun] = useState(0);

  const dayOptions = useMemo(
    () => Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1),
    [year, month],
  );

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const body: Record<string, unknown> = {
        gender, birthYear: year, birthMonth: month, birthDay: day,
      };
      if (hour !== '') {
        body.birthHour = Number(hour);
        body.birthMinute = minute;
      }
      const res = await fetch('/api/bazi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '排盘失败，请稍后重试');
      setResult(data as BaziResult);
      setSelectedDayun(0);
      setTimeout(() => document.getElementById('bazi-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (e) {
      setError(e instanceof Error ? e.message : '排盘失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  // ─── 五行个数统计：四柱干支各计一次 ─────────────────────
  const elementCounts = useMemo(() => {
    const counts: Record<string, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
    if (!result) return counts;
    for (const { key } of PILLAR_ORDER) {
      const p = result.chart.fourPillars[key];
      if (!p) continue;
      const se = STEM_ELEMENT[p.stem];
      const be = BRANCH_ELEMENT[p.branch];
      if (se) counts[se] += 1;
      if (be) counts[be] += 1;
    }
    return counts;
  }, [result]);

  const cardStyle: React.CSSProperties = {
    background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.9)',
    border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(200,160,60,0.2)'}`,
    borderRadius: '16px',
    padding: '24px',
  };
  const labelStyle: React.CSSProperties = {
    fontSize: '10px', letterSpacing: '0.4em', color: 'var(--ac)', opacity: 0.7,
    marginBottom: '16px', display: 'block',
  };
  const sectionTitle = (t: string) => (
    <h2 style={{ fontSize: '16px', fontWeight: 600, letterSpacing: '0.1em', color: 'var(--tx-0)', marginBottom: '4px' }}>{t}</h2>
  );

  const chart = result?.chart;
  const dayun = result?.dayun;
  const wuxing = result?.wuxing;
  const selectedStep = dayun?.list[selectedDayun];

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
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>八字排盘</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>四柱 · 大运 · 流年</span>
      </header>

      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>
        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>☰</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            四柱八字
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入出生年月日时，排出四柱八字、五行旺衰与大运流年
          </p>
        </div>

        {/* ── 输入表单 ── */}
        <div style={{ ...cardStyle, marginBottom: '24px' }}>
          <span style={labelStyle}>出生信息 · 公历</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <label style={{ flex: '1 1 140px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>出生年份</span>
              <select className="input-base" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {YEARS.map((y) => <option key={y} value={y}>{y} 年</option>)}
              </select>
            </label>
            <label style={{ flex: '1 1 100px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>月份</span>
              <select className="input-base" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTHS.map((m) => <option key={m} value={m}>{m} 月</option>)}
              </select>
            </label>
            <label style={{ flex: '1 1 100px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>日期</span>
              <select
                className="input-base" value={day}
                onChange={(e) => setDay(Number(e.target.value))}
              >
                {dayOptions.map((d) => <option key={d} value={d}>{d} 日</option>)}
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <label style={{ flex: '1 1 140px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>出生时辰（小时）</span>
              <select className="input-base" value={hour} onChange={(e) => setHour(e.target.value)}>
                <option value="">时辰未知</option>
                {HOURS.map((h) => <option key={h} value={h}>{h} 时</option>)}
              </select>
            </label>
            <label style={{ flex: '1 1 100px', opacity: hour === '' ? 0.4 : 1 }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>分钟</span>
              <select className="input-base" value={minute} onChange={(e) => setMinute(Number(e.target.value))} disabled={hour === ''}>
                {MINUTES.map((m) => <option key={m} value={m}>{m} 分</option>)}
              </select>
            </label>
            <div style={{ flex: '1 1 140px' }}>
              <span style={{ display: 'block', fontSize: '12px', color: 'var(--tx-3)', marginBottom: '6px' }}>性别</span>
              <div className="tab-container" style={{ width: '100%' }}>
                {([['male', '男'], ['female', '女']] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    className={`tab-item${gender === v ? ' active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setGender(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {hour === '' && (
            <p style={{ fontSize: '12px', color: 'var(--tx-3)', marginBottom: '16px', lineHeight: 1.6 }}>
              时辰未知时只排年、月、日三柱，不排时柱；大运起运时间可能晚一年（以实际为准）。
            </p>
          )}

          {error && (
            <div style={{
              fontSize: '13px', color: '#a83228', background: 'rgba(168,50,40,0.08)',
              border: '1px solid rgba(168,50,40,0.25)', borderRadius: '8px',
              padding: '10px 14px', marginBottom: '16px',
            }}>
              {error}
            </div>
          )}

          <button className="btn-accent" onClick={submit} disabled={loading} style={{ opacity: loading ? 0.6 : 1 }}>
            {loading ? '排盘中…' : '开始排盘'}
          </button>
        </div>

        {/* ── 结果 ── */}
        {result && chart && dayun && wuxing && (
          <div id="bazi-result" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* 四柱 + 日主 */}
            <section style={cardStyle}>
              <span style={labelStyle}>四柱八字</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
                <span style={{ fontSize: '15px', color: 'var(--tx-2)' }}>日主</span>
                <span style={{ fontSize: '28px', fontWeight: 700, color: 'var(--ac)' }}>{chart.dayMaster}</span>
                <span style={{ fontSize: '13px', color: 'var(--tx-3)' }}>
                  日主五行：{wuxing.dayMaster.element}
                  {chart.mingGong ? ` · 命宫：${chart.mingGong}` : ''}
                  {chart.taiYuan ? ` · 胎元：${chart.taiYuan}` : ''}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                {PILLAR_ORDER.map(({ key, label }) => {
                  const p = chart.fourPillars[key];
                  const isDay = key === 'day';
                  return (
                    <div key={key} style={{
                      border: `1px solid ${isDay ? 'var(--ac-bdr)' : 'var(--bdr)'}`,
                      background: isDay ? 'var(--ac-bg)' : 'var(--bg-1)',
                      borderRadius: '12px', padding: '16px',
                    }}>
                      {p ? (
                        <>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '10px' }}>
                            <span style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)' }}>{label}</span>
                            {p.kongWang.isKong && (
                              <span style={{ fontSize: '10px', color: '#a83228', border: '1px solid rgba(168,50,40,0.3)', borderRadius: '4px', padding: '1px 5px' }}>空亡</span>
                            )}
                          </div>
                          <div style={{ fontSize: '26px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--tx-0)', marginBottom: '2px' }}>
                            {p.stem}{p.branch}
                          </div>
                          <div style={{ fontSize: '13px', color: 'var(--ac)', marginBottom: '10px' }}>
                            {p.tenGod ?? '—'}
                            {p.diShi ? <span style={{ color: 'var(--tx-3)', marginLeft: '8px' }}>{p.diShi}</span> : null}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--tx-2)', lineHeight: 1.8 }}>
                            <div>藏干：{p.hiddenStems.length
                              ? p.hiddenStems.map((h) => `${h.stem}（${h.qiType}·${h.tenGod}）`).join('、')
                              : '—'}</div>
                            <div>纳音：{p.naYin ?? '—'}</div>
                            <div>神煞：{p.shenSha.length ? p.shenSha.join('、') : '—'}</div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)', marginBottom: '10px' }}>{label}</div>
                          <div style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.8 }}>
                            时辰未知，未排此时柱
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--tx-3)', lineHeight: 1.8 }}>
                空亡：{chart.kongWang.xun}旬 · 空 {chart.kongWang.kongZhi.join('、')}
                {chart.relations.length > 0 && (
                  <span style={{ display: 'block', marginTop: '4px' }}>
                    干支关系：{chart.relations.map((r) => `${r.pillars.join('')} ${r.type}`).join('、')}
                  </span>
                )}
              </div>
            </section>

            {/* 五行统计 */}
            <section style={cardStyle}>
              {sectionTitle('五行统计')}
              <p style={{ fontSize: '12px', color: 'var(--tx-3)', marginBottom: '16px' }}>
                四柱干支五行个数（天干地支各计一次）；旺衰以月令为准，个数仅作参考
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                {ELEMENTS.map((el) => {
                  const n = elementCounts[el];
                  const missing = wuxing.missingElements.includes(el);
                  return (
                    <div key={el} style={{
                      flex: '1 1 90px', textAlign: 'center', padding: '12px 8px',
                      borderRadius: '12px', border: `1px solid ${missing ? 'rgba(168,50,40,0.35)' : 'var(--bdr)'}`,
                      background: missing ? 'rgba(168,50,40,0.06)' : 'var(--bg-1)',
                    }}>
                      <div style={{ fontSize: '22px', fontWeight: 700, color: ELEMENT_COLOR[el] }}>{el}</div>
                      <div style={{ fontSize: '13px', color: 'var(--tx-1)', marginTop: '2px' }}>{n} 个</div>
                      {missing && <div style={{ fontSize: '11px', color: '#a83228', marginTop: '2px' }}>缺失</div>}
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.9 }}>
                <div>
                  月令：{wuxing.monthCommand.branch}（{wuxing.monthCommand.element}）· 日主处{wuxing.monthCommand.dayMasterState}地
                </div>
                <div>
                  月令旺衰：{Object.entries(wuxing.monthCommand.states)
                    .map(([state, el]) => `${el}${state}`).join('、')}
                </div>
                {wuxing.missingElements.length > 0
                  ? <div>缺失五行：{wuxing.missingElements.join('、')}</div>
                  : <div>五行齐全，无缺失</div>}
                {wuxing.stemRoots && wuxing.stemRoots.length > 0 && (
                  <div style={{ marginTop: '8px' }}>
                    天干通根：{wuxing.stemRoots.map((s) =>
                      `${s.label}${s.stem}（${s.element}）：${s.roots.length ? s.roots.map((r) => r.description).join('；') : '无根'}`,
                    ).join(' ｜ ')}
                  </div>
                )}
              </div>
            </section>

            {/* 大运 */}
            <section style={cardStyle}>
              {sectionTitle('大运')}
              <p style={{ fontSize: '12px', color: 'var(--tx-3)', marginBottom: '16px' }}>
                {dayun.startAgeDetail}
                {dayun.direction ? ` · ${dayun.direction === 'forward' ? '顺行' : '逆行'}` : ''}
                {dayun.startRange?.yearShift === 1 ? ' · 时辰未知，各步大运可能晚一年交运' : ''}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
                {dayun.list.map((step, i) => {
                  const endYear = i + 1 < dayun.list.length ? dayun.list[i + 1].startYear - 1 : step.startYear + 9;
                  const active = i === selectedDayun;
                  return (
                    <button
                      key={step.startYear}
                      type="button"
                      onClick={() => setSelectedDayun(i)}
                      style={{
                        border: `1px solid ${active ? 'var(--ac)' : 'var(--bdr-med)'}`,
                        background: active ? 'var(--ac-bg)' : 'var(--bg-1)',
                        borderRadius: '10px', padding: '10px 14px', cursor: 'pointer',
                        textAlign: 'left', minWidth: '118px',
                      }}
                    >
                      <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--tx-0)' }}>{step.ganZhi}</div>
                      <div style={{ fontSize: '11px', color: 'var(--ac)', marginTop: '2px' }}>
                        {step.tenGod} · {step.startAge} 岁起
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginTop: '2px' }}>
                        {step.startYear}–{endYear} 年
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 选中大运详情 + 流年 */}
              {selectedStep && (
                <div>
                  <div style={{
                    border: '1px solid var(--ac-bdr)', background: 'var(--ac-bg)',
                    borderRadius: '12px', padding: '16px', marginBottom: '16px',
                  }}>
                    <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--tx-0)', marginBottom: '6px' }}>
                      {selectedStep.ganZhi} 大运 · {selectedStep.startAge} 岁起（{selectedStep.startYear} 年起）
                    </div>
                    <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.9 }}>
                      <div>天干十神：{selectedStep.tenGod} · 地支十神：{selectedStep.branchTenGod}</div>
                      <div>纳音：{selectedStep.naYin} · 长生：{selectedStep.diShi}</div>
                      <div>藏干：{selectedStep.hiddenStems.map((h) => `${h.stem}（${h.qiType}·${h.tenGod}）`).join('、')}</div>
                      <div>神煞：{selectedStep.shenSha.length ? selectedStep.shenSha.join('、') : '—'}</div>
                    </div>
                  </div>

                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--tx-0)', marginBottom: '10px', letterSpacing: '0.08em' }}>
                    流年
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '8px' }}>
                    {selectedStep.liunianList.map((ln) => (
                      <div key={ln.year} style={{
                        border: '1px solid var(--bdr)', background: 'var(--bg-1)',
                        borderRadius: '10px', padding: '10px 12px',
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--tx-0)' }}>{ln.ganZhi}</span>
                          <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>{ln.year} 年 · {ln.age} 岁</span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--ac)', marginTop: '4px' }}>{ln.tenGod}</div>
                        <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginTop: '4px', lineHeight: 1.7 }}>
                          纳音：{ln.nayin} · {ln.diShi}
                          {ln.taiSui.length > 0 && <><br />太岁：{ln.taiSui.join('、')}</>}
                          {ln.shenSha.length > 0 && <><br />神煞：{ln.shenSha.join('、')}</>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
