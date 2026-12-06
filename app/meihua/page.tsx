'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from '@/components/ThemeProvider';
import type { MeihuaOutput } from 'taibu-core/meihua';

type HexagramInfo = MeihuaOutput['mainHexagram'];

type Method = 'time' | 'number_pair';

// datetime-local 需要的本地时间格式 YYYY-MM-DDTHH:MM
function localDateTimeString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const OUTCOME_STYLE: Record<string, { label: string; color: string; bg: string; border: string }> = {
  '吉': { label: '吉', color: '#2D7A4A', bg: 'rgba(45,122,74,0.10)', border: 'rgba(45,122,74,0.35)' },
  '平': { label: '平', color: '#8A7018', bg: 'rgba(138,112,24,0.10)', border: 'rgba(138,112,24,0.35)' },
  '凶': { label: '凶', color: '#A83228', bg: 'rgba(168,50,40,0.10)', border: 'rgba(168,50,40,0.35)' },
};

const PHASE_LABEL: Record<string, string> = {
  early: '初期',
  middle: '中期',
  late: '后期',
};

const CHINESE_NUM = ['一', '二', '三', '四', '五', '六'];

function HexagramCard({
  title, hex, movingLine, highlight,
}: {
  title: string;
  hex: HexagramInfo | undefined;
  movingLine?: number;
  highlight?: boolean;
}) {
  if (!hex) return null;
  return (
    <div style={{
      border: `1px solid ${highlight ? 'var(--ac-bdr)' : 'var(--bdr-med)'}`,
      borderRadius: '12px',
      padding: '18px',
      background: highlight ? 'var(--ac-bg)' : 'var(--bg-card)',
      flex: 1,
      minWidth: '220px',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '4px' }}>
        <span style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)' }}>{title}</span>
        <span style={{ fontSize: '20px', fontWeight: 600, color: 'var(--tx-0)' }}>{hex.name}</span>
        <span style={{ fontSize: '12px', color: 'var(--tx-3)' }}>{hex.code}</span>
      </div>
      <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.8 }}>
        <div>上卦：{hex.upperTrigram.name}（{hex.upperTrigram.element}）</div>
        <div>下卦：{hex.lowerTrigram.name}（{hex.lowerTrigram.element}）</div>
        <div>五行：{hex.element}</div>
        {movingLine !== undefined && (
          <div>动爻：第{CHINESE_NUM[movingLine - 1] ?? movingLine}爻</div>
        )}
      </div>
      {hex.guaCi && (
        <div style={{ marginTop: '10px', fontSize: '13px', lineHeight: 1.75, color: 'var(--tx-2)' }}>
          <span style={{ color: 'var(--ac)', fontSize: '11px', letterSpacing: '0.2em' }}>卦辞 </span>
          {hex.guaCi}
        </div>
      )}
      {hex.xiangCi && (
        <div style={{ marginTop: '6px', fontSize: '13px', lineHeight: 1.75, color: 'var(--tx-2)' }}>
          <span style={{ color: 'var(--ac)', fontSize: '11px', letterSpacing: '0.2em' }}>象辞 </span>
          {hex.xiangCi}
        </div>
      )}
    </div>
  );
}

export default function MeihuaPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [question, setQuestion] = useState('');
  const [method, setMethod] = useState<Method>('time');
  const [date, setDate] = useState(() => localDateTimeString(new Date()));
  const [numA, setNumA] = useState('');
  const [numB, setNumB] = useState('');
  const [result, setResult] = useState<MeihuaOutput | null>(null);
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

  const submit = async () => {
    setError(null);
    if (!question.trim()) {
      setError('请先填写占问事项');
      return;
    }
    if (method === 'time' && !date) {
      setError('请选择起卦时间');
      return;
    }
    let numbers: number[] | undefined;
    if (method === 'number_pair') {
      const a = Number(numA);
      const b = Number(numB);
      if (numA.trim() === '' || numB.trim() === '' || !Number.isFinite(a) || !Number.isFinite(b)) {
        setError('报数起卦需要输入两个数字');
        return;
      }
      numbers = [a, b];
    }

    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/meihua', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: question.trim(),
          date,
          method,
          ...(numbers ? { numbers } : {}),
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : '起卦失败，请重试';
        setError(msg);
        return;
      }
      setResult(data as MeihuaOutput);
    } catch {
      setError('网络异常，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const outcome = result ? OUTCOME_STYLE[result.judgement.outcome] ?? OUTCOME_STYLE['平'] : null;
  const gz = result?.ganZhiTime;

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
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>梅花易数</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>时间起卦 · 报数起卦</span>
      </header>

      {/* 主体 */}
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>✦</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            梅花易数
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            心有所问，卦有所应。输入占问事项，按时间或报数起卦，得本卦、互卦、变卦与体用生克之断
          </p>
        </div>

        {/* 起卦表单 */}
        <div style={{ ...cardStyle, marginBottom: '24px' }}>
          <span style={labelStyle}>起卦</span>

          <label style={{ display: 'block', fontSize: '13px', color: 'var(--tx-2)', marginBottom: '6px' }}>
            占问事项
          </label>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="例如：今年适合换工作吗？"
            className="input-base"
            style={{ marginBottom: '20px' }}
          />

          <label style={{ display: 'block', fontSize: '13px', color: 'var(--tx-2)', marginBottom: '6px' }}>
            起卦方式
          </label>
          <div className="tab-container" style={{ marginBottom: '16px' }}>
            <button
              type="button"
              className={`tab-item${method === 'time' ? ' active' : ''}`}
              onClick={() => setMethod('time')}
            >
              时间起卦
            </button>
            <button
              type="button"
              className={`tab-item${method === 'number_pair' ? ' active' : ''}`}
              onClick={() => setMethod('number_pair')}
            >
              报数起卦
            </button>
          </div>

          {method === 'time' ? (
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--tx-2)', marginBottom: '6px' }}>
                起卦时间（当地时间）
              </label>
              <input
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input-base"
                style={{ maxWidth: '280px' }}
              />
              <p style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '8px', lineHeight: 1.6 }}>
                以年月日时起卦：年数 + 月数 + 日数取上卦，再加时数取下卦与动爻。
              </p>
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: '13px', color: 'var(--tx-2)', marginBottom: '6px' }}>
                任意报两个数字
              </label>
              <div style={{ display: 'flex', gap: '12px', maxWidth: '360px' }}>
                <input
                  type="number"
                  value={numA}
                  onChange={(e) => setNumA(e.target.value)}
                  placeholder="第一个数"
                  className="input-base"
                />
                <input
                  type="number"
                  value={numB}
                  onChange={(e) => setNumB(e.target.value)}
                  placeholder="第二个数"
                  className="input-base"
                />
              </div>
              <p style={{ fontSize: '12px', color: 'var(--tx-3)', marginTop: '8px', lineHeight: 1.6 }}>
                第一个数取上卦，第二个数取下卦；两数之和再加起卦时数取动爻。
              </p>
            </div>
          )}

          <div style={{ marginTop: '24px' }}>
            <button
              onClick={submit}
              disabled={loading}
              style={{
                padding: '14px 40px', borderRadius: 'var(--r-pill)', border: 'none',
                background: loading ? 'var(--bg-2)' : 'linear-gradient(135deg, #9a6210, #c88020)',
                color: loading ? 'var(--tx-3)' : '#fff8e8', fontSize: '14px', fontWeight: 600,
                letterSpacing: '0.15em', cursor: loading ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
                transition: 'transform 0.15s',
              }}
            >
              {loading ? '起卦中…' : '开始起卦'}
            </button>
            {error && (
              <div style={{ marginTop: '16px', fontSize: '13px', color: '#dc2626' }}>
                {error}
              </div>
            )}
          </div>
        </div>

        {/* ═══ 起卦结果 ═══ */}
        {result && (
          <div className="animate-fade-up" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

            {/* 吉凶结论 */}
            <div style={{
              ...cardStyle,
              borderColor: outcome?.border,
              background: outcome?.bg,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                <span style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  width: '40px', height: '40px', borderRadius: '50%',
                  background: outcome?.color, color: '#fff',
                  fontSize: '20px', fontWeight: 700,
                }}>
                  {result.judgement.outcome}
                </span>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--tx-0)' }}>
                    {result.judgement.summary}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--tx-3)', letterSpacing: '0.2em', marginTop: '2px' }}>
                    占问：{result.question}
                  </div>
                </div>
              </div>
              {result.judgement.basis.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: '20px', fontSize: '13px', lineHeight: 1.8, color: 'var(--tx-2)' }}>
                  {result.judgement.basis.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
              {gz && (
                <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--tx-3)' }}>
                  起卦干支：{gz.year.gan}{gz.year.zhi}年　{gz.month.gan}{gz.month.zhi}月　{gz.day.gan}{gz.day.zhi}日　{gz.hour.gan}{gz.hour.zhi}时
                </div>
              )}
            </div>

            {/* 本卦 / 互卦 / 变卦 */}
            <div style={{ ...cardStyle }}>
              <span style={labelStyle}>卦象</span>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <HexagramCard title="本卦" hex={result.mainHexagram} movingLine={result.movingLine} highlight />
                <HexagramCard title="互卦" hex={result.nuclearHexagram} />
                <HexagramCard title="变卦" hex={result.changedHexagram} />
              </div>
              {(result.oppositeHexagram || result.reversedHexagram) && (
                <div style={{ marginTop: '14px', fontSize: '13px', color: 'var(--tx-2)', lineHeight: 1.8 }}>
                  {result.oppositeHexagram && <div>错卦：{result.oppositeHexagram.name}</div>}
                  {result.reversedHexagram && <div>综卦：{result.reversedHexagram.name}</div>}
                </div>
              )}
            </div>

            {/* 体用生克 */}
            <div style={{ ...cardStyle }}>
              <span style={labelStyle}>体用生克</span>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <div style={{ flex: 1, minWidth: '160px', border: '1px solid var(--bdr-med)', borderRadius: '12px', padding: '16px', background: 'var(--bg-card)' }}>
                  <div style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)', marginBottom: '6px' }}>体卦（我）</div>
                  <div style={{ fontSize: '18px', fontWeight: 600, color: 'var(--tx-0)' }}>
                    {result.bodyTrigram.name}
                    <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--tx-3)', marginLeft: '8px' }}>
                      {result.bodyTrigram.code} · {result.bodyTrigram.element} · 数 {result.bodyTrigram.number}
                    </span>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: '160px', border: '1px solid var(--bdr-med)', borderRadius: '12px', padding: '16px', background: 'var(--bg-card)' }}>
                  <div style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)', marginBottom: '6px' }}>用卦（事）</div>
                  <div style={{ fontSize: '18px', fontWeight: 600, color: 'var(--tx-0)' }}>
                    {result.useTrigram.name}
                    <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--tx-3)', marginLeft: '8px' }}>
                      {result.useTrigram.code} · {result.useTrigram.element} · 数 {result.useTrigram.number}
                    </span>
                  </div>
                </div>
              </div>
              <div style={{ fontSize: '14px', color: 'var(--tx-0)', marginBottom: '4px' }}>
                {result.bodyUseRelation.relation}
                <span style={{
                  fontSize: '11px', marginLeft: '10px', padding: '2px 10px', borderRadius: 'var(--r-pill)',
                  color: result.bodyUseRelation.favorable ? '#2D7A4A' : '#A83228',
                  background: result.bodyUseRelation.favorable ? 'rgba(45,122,74,0.10)' : 'rgba(168,50,40,0.10)',
                  border: `1px solid ${result.bodyUseRelation.favorable ? 'rgba(45,122,74,0.35)' : 'rgba(168,50,40,0.35)'}`,
                }}>
                  {result.bodyUseRelation.favorable ? '体用相利' : '体用相损'}
                </span>
              </div>
              <p style={{ fontSize: '13px', lineHeight: 1.75, color: 'var(--tx-2)', margin: '4px 0 0' }}>
                {result.bodyUseRelation.summary}
              </p>
              <p style={{ fontSize: '12px', lineHeight: 1.7, color: 'var(--tx-3)', margin: '10px 0 0' }}>
                体用生克仅供参考，最终吉凶以结论为准——体用相生也可能因月令、变卦等因素终判为凶。
              </p>
            </div>

            {/* 月令旺衰 + 应期 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }} className="meihua-grid">
              <div style={cardStyle}>
                <span style={labelStyle}>月令旺衰</span>
                <div style={{ fontSize: '13px', color: 'var(--tx-2)', lineHeight: 2 }}>
                  <div>月支：{result.seasonalState.monthBranch}</div>
                  <div>体卦：<strong style={{ color: 'var(--tx-0)', fontWeight: 600 }}>{result.seasonalState.body}</strong></div>
                  <div>用卦：<strong style={{ color: 'var(--tx-0)', fontWeight: 600 }}>{result.seasonalState.use}</strong></div>
                  {result.seasonalState.bodyMutual && <div>体互：{result.seasonalState.bodyMutual}</div>}
                  {result.seasonalState.useMutual && <div>用互：{result.seasonalState.useMutual}</div>}
                  {result.seasonalState.changed && <div>变卦：{result.seasonalState.changed}</div>}
                </div>
                <p style={{ fontSize: '12px', color: 'var(--tx-3)', margin: '10px 0 0', lineHeight: 1.7 }}>
                  旺相休囚死：体卦得月令之助则旺，失令则衰，须结合体用生克同看。
                </p>
              </div>

              <div style={cardStyle}>
                <span style={labelStyle}>应期提示</span>
                {result.timingHints.length === 0 ? (
                  <p style={{ fontSize: '13px', color: 'var(--tx-3)' }}>暂无应期提示</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {result.timingHints.map((h, i) => (
                      <div key={i} style={{ fontSize: '13px', lineHeight: 1.7, color: 'var(--tx-2)' }}>
                        <span style={{
                          fontSize: '11px', padding: '2px 8px', borderRadius: 'var(--r-pill)',
                          border: '1px solid var(--ac-bdr)', color: 'var(--ac)', marginRight: '8px',
                        }}>
                          {PHASE_LABEL[h.phase] ?? h.phase}
                        </span>
                        <strong style={{ color: 'var(--tx-0)', fontWeight: 600 }}>{h.trigger}</strong>
                        <div style={{ marginTop: '2px' }}>{h.summary}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 免责 */}
            <p style={{ fontSize: '12px', color: 'var(--tx-3)', textAlign: 'center', lineHeight: 1.7 }}>
              梅花易数占断仅供参考娱乐，不构成任何决策依据；涉及健康、财务、法律等重大事项，请以专业意见为准。
            </p>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 680px) {
          .meihua-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
