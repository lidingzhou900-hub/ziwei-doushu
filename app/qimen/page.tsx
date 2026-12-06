'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from '@/components/ThemeProvider';
import type { QimenOutput } from 'taibu-core/qimen';

// QimenPalaceInfo 未从 'taibu-core/qimen' 入口导出，从 QimenOutput 派生
type QimenPalaceInfo = QimenOutput['palaces'][number];

// ─── 九宫格排布（传统奇门九宫位置，按宫号 palaceIndex）───
//   巽四(左上) 离九(中上) 坤二(右上)
//   震三(左中) 中五(正中) 兑七(右中)
//   艮八(左下) 坎一(中下) 乾六(右下)
const GRID: number[][] = [
  [4, 9, 2],
  [3, 5, 7],
  [8, 1, 6],
];

const PAN_TYPE_OPTIONS = [
  { value: 'zhuan', label: '转盘' },
  { value: 'fei', label: '飞盘' },
] as const;

const JU_METHOD_OPTIONS = [
  { value: 'chaibu', label: '拆补' },
  { value: 'maoshan', label: '茅山' },
  { value: 'equal', label: '节气均分' },
] as const;

function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function QimenPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // ─── 表单状态 ─────────────────────────────────────────
  const [date, setDate] = useState(todayDateString());
  const [hour, setHour] = useState(String(new Date().getHours()));
  const [minute, setMinute] = useState(String(new Date().getMinutes()));
  const [panType, setPanType] = useState<'zhuan' | 'fei'>('zhuan');
  const [juMethod, setJuMethod] = useState<'chaibu' | 'maoshan' | 'equal'>('chaibu');
  const [question, setQuestion] = useState('');

  // ─── 起局结果状态 ─────────────────────────────────────
  const [result, setResult] = useState<QimenOutput | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  // ─── 提交起局 ─────────────────────────────────────────
  const runQimen = async () => {
    setError(null);
    if (!date) {
      setError('请先选择起局日期');
      return;
    }
    const [year, month, day] = date.split('-').map(Number);
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/qimen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          year,
          month,
          day,
          hour: Number(hour),
          minute: Number(minute),
          panType,
          juMethod,
          question: question.trim() || undefined,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
            ? (data as { error: string }).error
            : '起局失败，请重试';
        throw new Error(msg);
      }
      setResult(data as QimenOutput);
    } catch (e) {
      setError(e instanceof Error ? e.message : '起局失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  // 按宫号取宫
  const palaceByIndex = (palaces: QimenPalaceInfo[], index: number): QimenPalaceInfo | undefined =>
    palaces.find((p) => p.palaceIndex === index);

  // ─── 九宫格单宫 ───────────────────────────────────────
  const renderPalace = (palace: QimenPalaceInfo) => {
    const isZhiFu = result?.zhiFu.palace === palace.palaceIndex;
    const isZhiShi = result?.zhiShi.palace === palace.palaceIndex;
    return (
      <div
        key={palace.palaceIndex}
        style={{
          borderRadius: '12px',
          padding: '12px 12px 10px',
          border: `1px solid ${
            isZhiFu || isZhiShi
              ? 'var(--ac-bdr)'
              : isDark ? 'rgba(255,255,255,0.1)' : 'rgba(200,160,60,0.2)'
          }`,
          background:
            isZhiFu || isZhiShi
              ? 'var(--ac-bg)'
              : isDark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.75)',
          minHeight: '168px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        {/* 宫名与宫号 */}
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--tx-0)', letterSpacing: '0.08em' }}>
            {palace.palaceName}宫
          </span>
          <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>
            {palace.palaceIndex === 5 ? '中五' : `${palace.direction} · ${palace.element}`}
          </span>
        </div>
        <div style={{ fontSize: '10px', color: 'var(--tx-3)', letterSpacing: '0.15em' }}>
          {palace.palaceIndex}宫
          {palace.isKongWang && <span style={{ color: '#dc2626', marginLeft: '6px' }}>旬空</span>}
          {palace.isYiMa && <span style={{ color: '#2563eb', marginLeft: '6px' }}>驿马</span>}
          {isZhiFu && <span style={{ color: 'var(--ac)', marginLeft: '6px' }}>值符</span>}
          {isZhiShi && <span style={{ color: 'var(--ac)', marginLeft: '6px' }}>值使</span>}
        </div>

        {/* 天盘干 / 地盘干 */}
        <div style={{ display: 'flex', gap: '12px', fontSize: '13px', lineHeight: 1.6 }}>
          <span style={{ color: 'var(--tx-2)' }}>
            天盘 <strong style={{ color: 'var(--tx-0)', fontWeight: 600 }}>{palace.heavenStem}</strong>
            <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}> {palace.heavenStemElement ?? ''}</span>
          </span>
          <span style={{ color: 'var(--tx-2)' }}>
            地盘 <strong style={{ color: 'var(--tx-0)', fontWeight: 600 }}>{palace.earthStem}</strong>
            <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}> {palace.earthStemElement ?? ''}</span>
          </span>
        </div>

        {/* 九星 / 八门 / 八神 */}
        <div style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--tx-2)' }}>
          <div>
            九星 <span style={{ color: 'var(--tx-0)', fontWeight: 500 }}>{palace.star}</span>
            <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}> {palace.starElement}</span>
          </div>
          <div>
            八门 <span style={{ color: 'var(--tx-0)', fontWeight: 500 }}>{palace.gate}</span>
            <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}> {palace.gateElement}</span>
          </div>
          <div>
            八神 <span style={{ color: 'var(--tx-0)', fontWeight: 500 }}>{palace.deity}</span>
          </div>
        </div>

        {/* 格局 */}
        {palace.formations.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: 'auto' }}>
            {palace.formations.map((f) => (
              <span
                key={f}
                style={{
                  fontSize: '11px', padding: '2px 8px', borderRadius: '999px',
                  border: '1px solid var(--ac-bdr)', color: 'var(--ac)',
                  background: 'var(--ac-bg)',
                }}
              >
                {f}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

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
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>奇门遁甲</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>时家奇门 · 转盘 / 飞盘</span>
      </header>

      {/* 主体 */}
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>☰</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            奇门遁甲
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入起局时间，排出时家奇门九宫盘 — 九星、八门、八神与格局一目了然
          </p>
        </div>

        {/* 起局表单 */}
        <div style={{ ...cardStyle, marginBottom: '24px' }}>
          <span style={labelStyle}>起局信息</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>起局日期</div>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-base"
                style={{ fontSize: '13px' }}
              />
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>小时（0–23）</div>
              <select value={hour} onChange={(e) => setHour(e.target.value)} className="input-base" style={{ fontSize: '13px' }}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={String(h)}>{String(h).padStart(2, '0')} 时</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>分钟（0–59）</div>
              <select value={minute} onChange={(e) => setMinute(e.target.value)} className="input-base" style={{ fontSize: '13px' }}>
                {Array.from({ length: 60 }, (_, m) => (
                  <option key={m} value={String(m)}>{String(m).padStart(2, '0')} 分</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginTop: '20px' }}>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>盘式</div>
              <div className="tab-container" style={{ width: '100%' }}>
                {PAN_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setPanType(opt.value)}
                    className={`tab-item ${panType === opt.value ? 'active' : ''}`}
                    style={{ flex: 1 }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>定局方法</div>
              <div className="tab-container" style={{ width: '100%' }}>
                {JU_METHOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setJuMethod(opt.value)}
                    className={`tab-item ${juMethod === opt.value ? 'active' : ''}`}
                    style={{ flex: 1 }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div style={{ marginTop: '20px' }}>
            <div style={{ fontSize: '12px', color: 'var(--tx-2)', marginBottom: '6px' }}>占问事项（可选）</div>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="例如：此事吉凶如何？何时有转机？"
              className="input-base"
              style={{ fontSize: '13px' }}
            />
          </div>

          <div style={{ textAlign: 'center', marginTop: '24px' }}>
            <button
              onClick={runQimen}
              disabled={loading}
              style={{
                padding: '14px 40px', borderRadius: 'var(--r-pill)', border: 'none',
                background: loading ? 'var(--bg-2)' : 'linear-gradient(135deg, #9a6210, #c88020)',
                color: loading ? 'var(--tx-3)' : '#fff8e8', fontSize: '14px', fontWeight: 600,
                letterSpacing: '0.15em', cursor: loading ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
                transition: 'transform 0.15s',
              }}
              onMouseEnter={(e) => { if (!loading) (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
            >
              {loading ? '起局中…' : '起 局'}
            </button>
            {error && (
              <div style={{ marginTop: '16px', fontSize: '13px', color: '#dc2626' }}>{error}</div>
            )}
          </div>
        </div>

        {/* ═══ 起局结果 ═══════════════════════════════════ */}
        {result && (
          <div className="animate-fade-up">
            {/* 局数总览 */}
            <div style={{ ...cardStyle, marginBottom: '20px' }}>
              <span style={labelStyle}>局数总览</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
                {[
                  { label: '阴阳遁', value: `${result.dunType === 'yang' ? '阳遁' : '阴遁'}${result.juNumber}局` },
                  { label: '上中下元', value: result.yuan },
                  { label: '旬首', value: result.xunShou },
                  { label: '值符', value: `${result.zhiFu.star}（${result.zhiFu.palace}宫）` },
                  { label: '值使', value: `${result.zhiShi.gate}（${result.zhiShi.palace}宫）` },
                  { label: '驿马', value: `${result.yiMa.branch}（${result.yiMa.palace}宫）` },
                ].map((item) => (
                  <div key={item.label} style={{
                    borderRadius: '10px', padding: '12px 14px',
                    border: '1px solid var(--bdr)', background: 'var(--bg-card)',
                  }}>
                    <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginBottom: '4px' }}>{item.label}</div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--tx-0)' }}>{item.value}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginTop: '12px' }}>
                <div style={{ borderRadius: '10px', padding: '12px 14px', border: '1px solid var(--bdr)', background: 'var(--bg-card)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginBottom: '4px' }}>时家四柱</div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--tx-0)', letterSpacing: '0.1em' }}>
                    {result.siZhu.year} · {result.siZhu.month} · {result.siZhu.day} · {result.siZhu.hour}
                  </div>
                </div>
                <div style={{ borderRadius: '10px', padding: '12px 14px', border: '1px solid var(--bdr)', background: 'var(--bg-card)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginBottom: '4px' }}>旬空</div>
                  <div style={{ fontSize: '13px', color: 'var(--tx-0)', lineHeight: 1.7 }}>
                    日空：{result.kongWang.dayKong.branches.join('、') || '无'}
                    （{result.kongWang.dayKong.palaces.join('、') || '—'}宫）
                    <br />
                    时空：{result.kongWang.hourKong.branches.join('、') || '无'}
                    （{result.kongWang.hourKong.palaces.join('、') || '—'}宫）
                  </div>
                </div>
                <div style={{ borderRadius: '10px', padding: '12px 14px', border: '1px solid var(--bdr)', background: 'var(--bg-card)' }}>
                  <div style={{ fontSize: '11px', color: 'var(--tx-3)', marginBottom: '4px' }}>日期 · 节气</div>
                  <div style={{ fontSize: '13px', color: 'var(--tx-0)', lineHeight: 1.7 }}>
                    阳历 {result.dateInfo.solarDate}<br />
                    农历 {result.dateInfo.lunarDate} · {result.dateInfo.solarTerm}
                  </div>
                </div>
              </div>

              {result.question && (
                <div style={{ marginTop: '12px', fontSize: '13px', color: 'var(--tx-2)' }}>
                  占问：{result.question}
                </div>
              )}
            </div>

            {/* 九宫格 */}
            <div style={{ ...cardStyle, marginBottom: '20px' }}>
              <span style={labelStyle}>九宫盘</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }} className="qimen-grid">
                {GRID.flat().map((palaceIndex) => {
                  const palace = palaceByIndex(result.palaces, palaceIndex);
                  return palace ? renderPalace(palace) : null;
                })}
              </div>
              <div style={{ marginTop: '12px', fontSize: '11px', color: 'var(--tx-3)', textAlign: 'center' }}>
                盘式：{result.panType === 'zhuan' ? '转盘' : result.panType === 'fei' ? '飞盘' : result.panType}
                {' · '}
                定局：{result.juMethod === 'chaibu' ? '拆补' : result.juMethod === 'maoshan' ? '茅山' : result.juMethod === 'equal' ? '节气均分' : result.juMethod}
              </div>
            </div>

            {/* 全盘格局 */}
            {(result.globalFormations.length > 0 || (result.boardFormations?.length ?? 0) > 0) && (
              <div style={{ ...cardStyle }}>
                <span style={labelStyle}>全盘格局</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {result.globalFormations.map((f) => (
                    <div key={f} style={{ display: 'flex', gap: '8px', fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.7 }}>
                      <span style={{ color: 'var(--ac)', flexShrink: 0 }}>◆</span>
                      <span>{f}</span>
                    </div>
                  ))}
                  {(result.boardFormations ?? []).map((f) => (
                    <div key={`board-${f}`} style={{ display: 'flex', gap: '8px', fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.7 }}>
                      <span style={{ color: 'var(--ac)', flexShrink: 0 }}>◆</span>
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p style={{ marginTop: '20px', fontSize: '11px', color: 'var(--tx-3)', textAlign: 'center', lineHeight: 1.7 }}>
              奇门遁甲仅供参考学习，不作绝对断言；涉及重大决策请以专业意见为准。
            </p>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 680px) {
          .qimen-grid { grid-template-columns: repeat(3, 1fr) !important; gap: 6px !important; }
        }
      `}</style>
    </div>
  );
}
