import type { ZiweiChart} from '@/lib/ziwei/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SILICONFLOW_URL = 'https://api.siliconflow.cn/v1/chat/completions';
const SILICONFLOW_MODEL = 'Qwen/Qwen3-32B';

const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const STAR_TYPE_LABEL: Record<string, string> = {
major: '主星',
minor: '辅星',
lucky: '吉星',
sha: '煞星',
};

function isRecord(value: unknown): value is Record<string, unknown> {
return typeof value === 'object' && value!== null &&!Array.isArray(value);
}

function jsonError(status: number, error: string): Response {
return new Response(JSON.stringify({ error}), {
status,
headers: { 'Content-Type': 'application/json; charset=utf-8'},
});
}

/** 把一张命盘序列化成结构化文本，供模型严格按盘解读。 */
function serializeChart(chart: ZiweiChart, label: string): string {
const { birthInfo: b, lunarInfo: l} = chart;
const lines: string[] = [];
lines.push(``);
lines.push(
`出生信息：公历 ${b.year}年${b.month}月${b.day}日，时辰 ${BRANCHES[b.hour]?? '?'}时，性别 ${b.gender === 'male'? '男': '女'}${b.name? `，姓名 ${b.name}`: ''}${b.province || b.city? `，出生地 ${b.province?? ''}${b.city?? ''}`: ''}`,
);
lines.push(
`农历：${l.lunarYear}年${l.isLeapMonth? '闰': ''}${Math.abs(l.lunarMonth)}月${l.lunarDay}日（${STEMS[l.yearStem]?? '?'}${BRANCHES[l.yearBranch]?? '?'}年）` +
(l.fourPillars? `；四柱：${l.fourPillars.join(' ')}`: ''),
);
lines.push(
`命宫：${BRANCHES[chart.mingGongBranch]?? '?'}宫；身宫：${BRANCHES[chart.shenGongBranch]?? '?'}宫；五行局：${chart.wuxingJuName}；命主星：${chart.mingZhu?? '未给出'}；身主星：${chart.shenZhu?? '未给出'}；当前年龄：${chart.currentAge}岁`,
);
lines.push('十二宫：');
for (const palace of chart.palaces) {
const stars = palace.stars
.map((s) => {
const parts = [s.name, STAR_TYPE_LABEL[s.type]?? s.type];
if (s.brightnessRaw) parts.push(s.brightnessRaw);
if (s.siHua) parts.push(`化${s.siHua}`);
return parts.join('');
})
.join('、');
const marks: string[] = [];
if (palace.isMingGong) marks.push('命宫');
if (palace.isShenGong) marks.push('身宫');
if (palace.isEmpty) marks.push(`空宫${palace.borrowedFromName? `，借对宫${palace.borrowedFromName}主星 ${palace.borrowedStars?.join('、')?? ''}`: ''}`);
if (palace.selfSihua?.length) {
marks.push(`自化：${palace.selfSihua.map((m) => `${m.starName}化${m.siHua}`).join('、')}`);
}
if (palace.daXianAge) marks.push(`大限 ${palace.daXianAge[0]}-${palace.daXianAge[1]}岁`);
lines.push(
`- ${palace.name}（${STEMS[palace.stem]?? '?'}${BRANCHES[palace.branch]?? '?'}）：${stars || '无星'}${marks.length? `；${marks.join('；')}`: ''}`,
);
}
lines.push('大限：');
chart.daXians.forEach((dx, i) => {
const siHua = dx.siHua
? `；大限四化：${dx.stemName?? ''}干化禄${dx.siHua.lu}、化权${dx.siHua.quan}、化科${dx.siHua.ke}、化忌${dx.siHua.ji}`
: '';
lines.push(
`- 第${i + 1}限 ${dx.startAge}-${dx.endAge}岁，${dx.palaceName}（${BRANCHES[dx.palaceBranch]?? '?'}宫）${i === chart.currentDaXianIndex? '': ''}${siHua}`,
);
});
return lines.join('\n');
}

const SYSTEM_PROMPT = `你是紫微斗数命理师，严格按倪海厦《天纪》紫微斗数体系解读。以下是一张命盘的全部数据，你只能依据这些数据作答：

{chart}

解读规则（必须遵守）：
1. 只依据上面给出的盘面数据解读，绝不编造盘面没有的星曜、四化、自化、大限。
2. 不确定的地方明说不确定，不要用肯定的语气猜测。
3. 命理专名用拼音加英文对照，如 Zi Wei 紫微、Tian Ji 天机、Tai Yang 太阳、Wu Qu 武曲、Tan Lang 贪狼、Ju Men 巨门、Tian Liang 天梁、Qi Sha 七杀、Po Jun 破军、Lian Zhen 廉贞、Tian Fu 天府、Tian Xiang 天相、Tian Tong 天同。
4. 回答用中文，分段清晰：先讲命宫主星与格局总论，再按用户问题分宫论述，最后给出当前大限的注意事项与建议。
5. 命理仅供参考，不作绝对断言；涉及健康、财务、法律等重大事项，提醒用户以专业意见为准。`;

interface ChatMessage {
role: 'user' | 'assistant';
content: string;
}

function parseMessages(value: unknown): ChatMessage[] | null {
if (!Array.isArray(value) || value.length === 0) return null;
const out: ChatMessage[] = [];
for (const item of value) {
if (!isRecord(item)) return null;
if (item.role!== 'user' && item.role!== 'assistant') return null;
if (typeof item.content!== 'string') return null;
out.push({ role: item.role, content: item.content});
}
return out;
}

/**
* 把硅基流动的 SSE 流（data: {"choices":[{"delta":{"content":"..."}}]}）
* 逐块转成前端约定的格式（data: {"delta":{"text":"..."}}），结束时补 data: [DONE]。
*/
async function* relayUpstreamStream(
upstream: Response,
): AsyncGenerator<string, void, void> {
if (!upstream.body) return;
const reader = upstream.body.getReader();
const decoder = new TextDecoder();
let buffer = '';
try {
while (true) {
const { done, value} = await reader.read();
if (done) break;
buffer += decoder.decode(value, { stream: true});
const lines = buffer.split('\n');
buffer = lines.pop()?? '';
for (const rawLine of lines) {
const line = rawLine.endsWith('\r')? rawLine.slice(0, -1): rawLine;
if (!line.startsWith('data:')) continue;
const data = line.slice(5).trim();
if (data === '[DONE]') continue;
try {
const parsed: unknown = JSON.parse(data);
if (!isRecord(parsed)) continue;
const choices = parsed.choices;
if (!Array.isArray(choices) || choices.length === 0) continue;
const first = choices[0];
if (!isRecord(first)) continue;
const delta = first.delta;
if (!isRecord(delta)) continue;
const content = delta.content;
if (typeof content!== 'string' || content.length === 0) continue;
yield `data: ${JSON.stringify({ delta: { text: content}})}\n\n`;
} catch {
// 跳过无法解析的上游行，不中断流
}
}
}
} finally {
reader.releaseLock();
}
yield 'data: [DONE]\n\n';
}

export async function POST(req: Request): Promise<Response> {
let body: unknown;
try {
body = await req.json();
} catch {
return jsonError(400, '请求体不是合法的 JSON');
}
if (!isRecord(body)) {
return jsonError(400, '请求体格式错误，需要 {chart, messages}');
}

const { chart, messages} = body;
if (!isRecord(chart) ||!Array.isArray(chart.palaces)) {
return jsonError(400, '缺少命盘数据 chart');
}
const parsedMessages = parseMessages(messages);
if (!parsedMessages) {
return jsonError(400, '缺少对话内容 messages');
}

const apiKey = process.env.SILICONFLOW_API_KEY;
if (!apiKey) {
return jsonError(503, '未配置 SILICONFLOW_API_KEY，无法调用 AI 解读接口');
}

const systemPrompt = SYSTEM_PROMPT.replace('{chart}', serializeChart(chart as unknown as ZiweiChart, '命盘'));

let upstream: Response;
try {
upstream = await fetch(SILICONFLOW_URL, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
Authorization: `Bearer ${apiKey}`,
},
body: JSON.stringify({
model: SILICONFLOW_MODEL,
stream: true,
max_tokens: 2000,
messages: [{ role: 'system', content: systemPrompt},...parsedMessages],
}),
});
} catch {
return jsonError(502, '无法连接硅基流动服务，请稍后重试');
}

if (!upstream.ok) {
let detail = '';
try {
const errBody: unknown = await upstream.json();
if (isRecord(errBody) && isRecord(errBody.error) && typeof errBody.error.message === 'string') {
detail = errBody.error.message;
}
} catch {
// 忽略解析失败
}
return jsonError(502, `硅基流动接口返回错误（${upstream.status}）${detail? `：${detail}`: '，请稍后重试'}`);
}

const stream = new ReadableStream<string>({
async start(controller) {
try {
for await (const chunk of relayUpstreamStream(upstream)) {
controller.enqueue(chunk);
}
controller.close();
} catch {
controller.enqueue('data: [DONE]\n\n');
controller.close();
}
},
});

return new Response(stream, {
headers: {
'Content-Type': 'text/event-stream; charset=utf-8',
'Cache-Control': 'no-cache',
Connection: 'keep-alive',
},
});
}
