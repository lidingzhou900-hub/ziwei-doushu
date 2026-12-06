'use client';
import { useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import { formToBirthInfo } from '@/lib/ziwei/share';
import { generateChart as buildChart } from '@/lib/ziwei/algorithm';
import type { BirthInfo, ZiweiChart } from '@/lib/ziwei/types';
import { useTheme } from '@/components/ThemeProvider';

// ─── AiContent 渲染器（与 InsightPanel 一致）────────────────
function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      {lines.map((line, i) => {
        const hashMatch = line.match(/^#{1,4}\s+(.+)$/);
        if (hashMatch) {
          return (
            <div key={i} style={{ paddingTop: i === 0 ? 0 : '14px', paddingBottom: '4px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ac)', letterSpacing: '0.04em' }}>
                {hashMatch[1]}
              </span>
            </div>
          );
        }
        const sectionMatch = line.match(/^\*\*【(.+?)】\*\*$/);
        if (sectionMatch) {
          return (
            <div key={i} style={{ paddingTop: i === 0 ? 0 : '14px', paddingBottom: '4px' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ac)', letterSpacing: '0.04em' }}>
                【{sectionMatch[1]}】
              </span>
            </div>
          );
        }
        if (line.trim() === '') return <div key={i} style={{ height: '4px' }} />;
        const parts = line.split(/\*\*(.+?)\*\*/);
        return (
          <div key={i} style={{ fontSize: '13px', lineHeight: 1.75, color: 'var(--tx-2)' }}>
            {parts.map((part, j) =>
              j % 2 === 0
                ? part
                : <strong key={j} style={{ fontWeight: 500, color: 'var(--tx-0)' }}>{part}</strong>
            )}
          </div>
        );
      })}
      {streaming && (
        <span style={{
          display: 'inline-block', width: '7px', height: '13px',
          background: 'var(--ac)', opacity: 0.5, borderRadius: '2px',
          animation: 'pulse 1s ease-in-out infinite',
          verticalAlign: 'middle', marginLeft: '2px',
        }} />
      )}
    </div>
  );
}

// ─── 完整合盘分段：一次点击，分四段依次生成，拼成完整版 ────────
// Netlify 同步函数约 30 秒上限，完整合盘（约 3000 字）一次调用跑不完；
// 每段约 600–1100 字，单次调用可完成，四段拼起来就是完整版。
const HEMING_SECTIONS = [
  { title: '性格与命宫主星互补', question: '只分析第一部分：双方性格与命宫主星互补。约600字，只写这一部分，不要写其他部分。' },
  { title: '感情与夫妻宫', question: '只分析第二部分：感情与夫妻宫。约600字，只写这一部分，不要写其他部分。' },
  { title: '合作与官禄宫、财帛宫', question: '只分析第三部分：合作与官禄宫、财帛宫。约600字，只写这一部分，不要写其他部分。' },
  { title: '当前大限与相处建议', question: '只分析第四、五部分：当前大限的同步与错位、相处注意事项与建议，并给一个简短总结。约600字，只写这些，不要写其他部分。' },
];

// 单段流式调用：返回是否完整收到 [DONE]（没收到即被平台掐断，需重试）。
async function streamSection(
  chartA: ZiweiChart,
  chartB: ZiweiChart,
  question: string,
  onDelta: (text: string) => void,
): Promise<boolean> {
  try {
    const res = await fetch('/api/heming', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chartA, chartB, question }),
    });
    if (res.status === 404) throw new Error('api-missing');
    if (!res.ok || !res.body) return false;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let pendingLine = '';
    let sawDone = false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pendingLine += decoder.decode(value, { stream: true });
      const lines = pendingLine.split('\n');
      pendingLine = lines.pop() ?? '';
      for (const rawLine of lines) {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        if (!line.startsWith('data: ')) continue;
        const data = line.slice(6);
        if (data === '[DONE]') { sawDone = true; break; }
        try {
          const delta = JSON.parse(data).delta?.text ?? '';
          text += delta;
          onDelta(text);
        } catch { /* skip */ }
      }
      if (sawDone) break;
    }
    return sawDone;
  } catch (e) {
    if (e instanceof Error && e.message === 'api-missing') throw e;
    return false;
  }
}

export default function HemingPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // ─── 双方命盘状态 ─────────────────────────────────────────
  const [chartA, setChartA] = useState<ZiweiChart | null>(null);
  const [chartB, setChartB] = useState<ZiweiChart | null>(null);
  // 双方表单状态由 BirthForm onFormSave 同步到此处，统一按钮触发起盘
  const [formA, setFormA] = useState<BirthFormState | null>(null);
  const [formB, setFormB] = useState<BirthFormState | null>(null);

  // ─── AI 合盘分析状态 ─────────────────────────────────────
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [question, setQuestion] = useState('');
  const [analysisError, setAnalysisError] = useState(false);
  // 分段生成进度与断点续跑
  const [sectionProgress, setSectionProgress] = useState('');
  const [isFullReport, setIsFullReport] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const analysisTextRef = useRef('');
  const completedSectionsRef = useRef<Set<number>>(new Set());
  // 开源版不含 /api/heming：接口 404 时单独说明，而不是让用户反复重试
  const [apiMissing, setApiMissing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const analysisRef = useRef<HTMLDivElement>(null);

  // ─── 起盘（单次调用，返回 chart 给统一流程使用）──────────
  // 开源版不含后端 /api/generate：直接用本仓库的排盘引擎在浏览器里起盘
  const generateChart = useCallback(async (info: BirthInfo): Promise<ZiweiChart | null> => {
    try {
      return buildChart(info);
    } catch {
      return null;
    }
  }, []);

  // 表单是否填齐
  const isFormReady = (f: BirthFormState | null): boolean =>
    !!(f && f.year && f.month && f.day && f.gender && (f.unknownTime || (f.clockHour !== '' && f.clockMinute !== '')));

  // ─── 统一入口：起盘 + 合盘分析 ─────────────────────────────
  const runAnalysis = useCallback(async (q?: string) => {
    setFormError(null);
    if (!isFormReady(formA) || !isFormReady(formB)) {
      setFormError('请先填写双方完整出生信息');
      return;
    }
    setAnalyzing(true);
    setAnalysis('');
    setAnalysisError(false);
    setIsFullReport(false);

    try {
      // 每次按当前表单起盘，避免编辑出生信息后复用旧盘。
      const [cA, cB] = await Promise.all([
        generateChart(formToBirthInfo(formA!)),
        generateChart(formToBirthInfo(formB!)),
      ]);
      if (!cA || !cB) {
        setAnalysisError(true);
        setAnalyzing(false);
        return;
      }
      setChartA(cA);
      setChartB(cB);

      const res = await fetch('/api/heming', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chartA: cA, chartB: cB, question: q ?? undefined }),
      });
      if (res.status === 404) { setApiMissing(true); throw new Error('api-missing'); }
      if (!res.ok || !res.body) throw new Error();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = '';
      let pendingLine = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        pendingLine += decoder.decode(value, { stream: true });
        const lines = pendingLine.split('\n');
        pendingLine = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6);
          if (data === '[DONE]') break;
          try {
            const delta = JSON.parse(data).delta?.text ?? '';
            text += delta;
            setAnalysis(text);
          } catch { /* skip */ }
        }
      }
      // scroll to analysis
      setTimeout(() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch {
      setAnalysisError(true);
    } finally {
      setAnalyzing(false);
    }
  }, [formA, formB, generateChart]);

  // ─── 一次点击出完整版：四段依次生成，失败单段重试，支持断点续跑 ──
  const runFullAnalysis = useCallback(async (fresh = false) => {
    setFormError(null);
    if (!isFormReady(formA) || !isFormReady(formB)) {
      setFormError('请先填写双方完整出生信息');
      return;
    }
    setAnalyzing(true);
    setAnalysisError(false);
    setApiMissing(false);
    setIsFullReport(false);
    if (fresh || completedSectionsRef.current.size === 0) {
      completedSectionsRef.current = new Set();
      setCompletedCount(0);
      analysisTextRef.current = '';
      setAnalysis('');
    }

    try {
      const [cA, cB] = await Promise.all([
        generateChart(formToBirthInfo(formA!)),
        generateChart(formToBirthInfo(formB!)),
      ]);
      if (!cA || !cB) {
        setAnalysisError(true);
        setAnalyzing(false);
        return;
      }
      setChartA(cA);
      setChartB(cB);

      let fullText = analysisTextRef.current;
      for (let i = 0; i < HEMING_SECTIONS.length; i++) {
        if (completedSectionsRef.current.has(i)) continue;
        const section = HEMING_SECTIONS[i];
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          setSectionProgress(`正在分析第 ${i + 1}/4 部分：${section.title}${attempt > 0 ? '（重试）' : ''}…`);
          let sectionText = '';
          ok = await streamSection(cA, cB, section.question, (t) => {
            sectionText = t;
            setAnalysis(fullText + (fullText ? '\n\n' : '') + sectionText);
          });
          if (ok) {
            fullText = fullText + (fullText ? '\n\n' : '') + sectionText;
            analysisTextRef.current = fullText;
            completedSectionsRef.current.add(i);
            setCompletedCount(completedSectionsRef.current.size);
          }
        }
        if (!ok) {
          setAnalysisError(true);
          setSectionProgress('');
          setAnalyzing(false);
          return;
        }
      }
      setAnalysis(fullText);
      setIsFullReport(true);
      setSectionProgress('');
      setTimeout(() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch (e) {
      if (e instanceof Error && e.message === 'api-missing') setApiMissing(true);
      setAnalysisError(true);
    } finally {
      setAnalyzing(false);
      setSectionProgress('');
    }
  }, [formA, formB, generateChart]);

  // ─── 下载完整合盘报告（Markdown 文档）───────────────────────
  const downloadReport = useCallback(() => {
    const text = analysisTextRef.current || analysis;
    if (!text) return;
    const doc = `# 紫微合盘报告\n\n> 本报告由 AI 基于倪海厦《天纪》紫微斗数体系生成，仅供参考，不构成专业建议；涉及婚姻、财务、法律等重大事项，请以专业意见为准。\n\n${text}\n`;
    const blob = new Blob([doc], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '紫微合盘报告.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [analysis]);

  const copyReport = useCallback(async () => {
    const text = analysisTextRef.current || analysis;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setSectionProgress('已复制全文到剪贴板');
      setTimeout(() => setSectionProgress(''), 2000);
    } catch { /* 剪贴板不可用时忽略 */ }
  }, [analysis]);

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
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>合盘分析</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>感情 · 合伙 · 亲子 · 朋友</span>
      </header>

      {/* 主体 */}
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>☯</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            紫微合盘
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入两个人的出生信息，AI 基于倪海厦体系分析双方命盘的缘分匹配度、感情走向与相处建议
          </p>
        </div>

        {/* 双栏表单 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}
          className="heming-grid">
          {/* 甲方 */}
          <div style={cardStyle}>
            <span style={labelStyle}>甲方 — A</span>
            <BirthForm
              hideSubmit
              onSubmit={() => {}}
              onFormSave={setFormA}
            />
          </div>

          {/* 乙方 */}
          <div style={cardStyle}>
            <span style={labelStyle}>乙方 — B</span>
            <BirthForm
              hideSubmit
              onSubmit={() => {}}
              onFormSave={setFormB}
            />
          </div>
        </div>

        {/* ═══ 大合盘分析框（视觉中心，始终显示）════════════════ */}
        <div ref={analysisRef} style={{
          ...cardStyle,
          minHeight: '320px',
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: (!analysis && !analyzing) ? 'center' : 'flex-start',
        }}>
          {/* 区块标题 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: (analysis || analyzing) ? '20px' : '24px' }}>
            <span style={{ color: 'var(--ac)', opacity: 0.6 }}>◉</span>
            <span style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)' }}>合盘分析 · HEMING</span>
          </div>

          {/* 状态分支 */}
          {!analysis && !analyzing && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ fontSize: '13px', color: 'var(--tx-3)', marginBottom: '24px', lineHeight: 1.7 }}>
                填好双方出生信息后，点击下方按钮<br />
                AI 将基于倪海厦体系深度分析两人缘分匹配度<br />
                <span style={{ fontSize: '12px', opacity: 0.8 }}>完整版分四段依次生成，约需 1–2 分钟，完成后可下载报告文档</span>
              </div>
              <button
                onClick={() => runFullAnalysis()}
                style={{
                  padding: '14px 40px', borderRadius: 'var(--r-pill)', border: 'none',
                  background: 'linear-gradient(135deg, #9a6210, #c88020)',
                  color: '#fff8e8', fontSize: '14px', fontWeight: 600,
                  letterSpacing: '0.15em', cursor: 'pointer',
                  boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
                  transition: 'transform 0.15s',
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
              >
                开始合盘分析
              </button>
              {formError && (
                <div style={{ marginTop: '20px', fontSize: '13px', color: '#dc2626' }}>
                  {formError}
                </div>
              )}
            </div>
          )}

          {analyzing && !analysis && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px 0', color: 'var(--tx-3)', fontSize: '13px' }}>
              <div style={{
                width: '14px', height: '14px',
                border: '2px solid var(--bdr-med)', borderTopColor: 'var(--ac)',
                borderRadius: '50%', animation: 'spin 0.8s linear infinite',
              }} />
              {sectionProgress || '正在对比双方命盘…'}
            </div>
          )}

          {analysis && <AiContent text={analysis} streaming={analyzing} />}

          {analyzing && analysis && sectionProgress && (
            <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--tx-3)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '12px', height: '12px',
                border: '2px solid var(--bdr-med)', borderTopColor: 'var(--ac)',
                borderRadius: '50%', animation: 'spin 0.8s linear infinite',
              }} />
              {sectionProgress}
            </div>
          )}

          {analysisError && (
            <div style={{ padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--bdr)', background: 'var(--bg-card)', fontSize: '13px', color: 'var(--tx-2)', marginTop: '12px' }}>
              {apiMissing
                ? '开源版不含合盘 AI 分析接口（/api/heming），需要你自己实现后才能用。两人的命盘可以分别到「排盘」页（/chart）查看。'
                : '分析暂时不可用，请重试。'}
            </div>
          )}
        </div>

        {/* ═══ 完整报告操作：下载文档 / 复制全文 ═══════════════════ */}
        {isFullReport && analysis && !analyzing && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '16px' }}>
            <button
              onClick={downloadReport}
              style={{
                padding: '10px 20px', borderRadius: 'var(--r-pill)', border: 'none',
                background: 'linear-gradient(135deg, #9a6210, #c88020)',
                color: '#fff8e8', fontSize: '13px', fontWeight: 600,
                letterSpacing: '0.1em', cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
              }}
            >
              下载完整合盘报告
            </button>
            <button
              onClick={copyReport}
              style={{
                padding: '10px 20px', borderRadius: 'var(--r-pill)',
                border: '1px solid var(--bdr-med)', background: 'transparent',
                color: 'var(--tx-2)', fontSize: '13px', cursor: 'pointer',
              }}
            >
              复制全文
            </button>
            {sectionProgress === '已复制全文到剪贴板' && (
              <span style={{ fontSize: '12px', color: 'var(--tx-3)' }}>已复制全文到剪贴板</span>
            )}
          </div>
        )}

        {/* ═══ 断点续跑：某段失败时继续生成剩余部分 ═══════════════ */}
        {analysisError && !analyzing && completedCount > 0 && completedCount < HEMING_SECTIONS.length && (
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginTop: '16px', padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--bdr)', background: 'var(--bg-card)', fontSize: '13px', color: 'var(--tx-2)' }}>
            <span>已完成 {completedCount}/4 部分，第 {completedCount + 1} 部分生成失败，已保留前面内容。</span>
            <button
              onClick={() => runFullAnalysis()}
              style={{
                padding: '8px 16px', borderRadius: 'var(--r-pill)', border: 'none',
                background: 'var(--tx-0)', color: 'white', fontSize: '12px',
                fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap',
              }}
            >
              继续生成剩余部分
            </button>
          </div>
        )}

        {/* ═══ 针对合盘的追问聊天框（仅分析完成后显示）═══════════ */}
        {analysis && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)', marginBottom: '4px' }}>
              针对此次合盘继续追问
            </div>

            {/* 快捷问题 */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                '感情匹配度如何？',
                '适合合伙创业吗？',
                '两人结婚是否合适？',
                '哪方面最容易产生矛盾？',
                '财运是否互补？',
              ].map(q => (
                <button
                  key={q}
                  onClick={() => { setQuestion(q); runAnalysis(q); }}
                  disabled={analyzing}
                  style={{
                    fontSize: '12px', padding: '6px 14px',
                    borderRadius: 'var(--r-pill)',
                    border: '1px solid var(--bdr-med)',
                    background: 'transparent', color: 'var(--tx-2)',
                    cursor: analyzing ? 'not-allowed' : 'pointer',
                    opacity: analyzing ? 0.5 : 1,
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={e => { if (!analyzing) (e.currentTarget as HTMLElement).style.borderColor = 'var(--ac-bdr)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--bdr-med)'; }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* 输入框 + 追问按钮 */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !analyzing) runAnalysis(question || undefined); }}
                placeholder="继续追问，如：哪几年是两人感情关键期？"
                disabled={analyzing}
                className="input-base"
                style={{ fontSize: '13px', flex: 1 }}
              />
              <button
                onClick={() => runAnalysis(question || undefined)}
                disabled={analyzing}
                style={{
                  padding: '10px 20px', borderRadius: 'var(--r-sm)', border: 'none',
                  background: analyzing ? 'var(--bg-2)' : 'var(--tx-0)',
                  color: analyzing ? 'var(--tx-3)' : 'white',
                  fontSize: '13px', fontWeight: 500,
                  cursor: analyzing ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s', whiteSpace: 'nowrap',
                }}
              >
                {analyzing ? '分析中…' : '继续追问'}
              </button>
            </div>

            {/* 重新生成完整版 */}
            <button
              onClick={() => runFullAnalysis(true)}
              disabled={analyzing}
              style={{
                alignSelf: 'flex-start', fontSize: '12px', padding: '6px 14px',
                borderRadius: 'var(--r-pill)',
                border: '1px solid var(--bdr-med)',
                background: 'transparent', color: 'var(--tx-2)',
                cursor: analyzing ? 'not-allowed' : 'pointer',
                opacity: analyzing ? 0.5 : 1,
              }}
            >
              重新生成完整合盘报告
            </button>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 680px) {
          .heming-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
