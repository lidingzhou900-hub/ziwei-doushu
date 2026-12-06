import { calculateQimen } from 'taibu-core/qimen';
import type { QimenInput } from 'taibu-core/qimen';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * 奇门遁甲起局接口（时家奇门）。
 * 引擎内部会改全局 process.env.TZ 且懒加载 taibi，必须在服务端调用，
 * 绝不能在 client component 里直接调 calculateQimen。
 */
export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, '请求体不是合法的 JSON');
  }
  if (!isRecord(body)) {
    return jsonError(400, '请求体格式错误，需要 {year, month, day, hour}');
  }

  const { year, month, day, hour, minute, panType, juMethod, question } = body;

  if (!isIntInRange(year, 1900, 2100)) {
    return jsonError(400, '年份 year 必须是 1900–2100 之间的整数');
  }
  if (!isIntInRange(month, 1, 12)) {
    return jsonError(400, '月份 month 必须是 1–12 之间的整数');
  }
  if (!isIntInRange(day, 1, 31)) {
    return jsonError(400, '日期 day 必须是 1–31 之间的整数');
  }
  if (!isIntInRange(hour, 0, 23)) {
    return jsonError(400, '小时 hour 必须是 0–23 之间的整数');
  }
  if (minute !== undefined && !isIntInRange(minute, 0, 59)) {
    return jsonError(400, '分钟 minute 必须是 0–59 之间的整数');
  }
  // 校验日期真实存在（如 2 月 30 日、4 月 31 日）
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return jsonError(400, `${year}年${month}月没有${day}日，请检查日期`);
  }
  if (panType !== undefined && panType !== 'zhuan' && panType !== 'fei') {
    return jsonError(400, '盘式 panType 只能是 zhuan（转盘）或 fei（飞盘）');
  }
  if (
    juMethod !== undefined &&
    juMethod !== 'chaibu' &&
    juMethod !== 'maoshan' &&
    juMethod !== 'equal'
  ) {
    return jsonError(400, '定局方法 juMethod 只能是 chaibu（拆补）、maoshan（茅山）或 equal（节气均分）');
  }
  if (question !== undefined && typeof question !== 'string') {
    return jsonError(400, '占问事项 question 必须是字符串');
  }

  const input: QimenInput = {
    year,
    month,
    day,
    hour,
    minute: minute ?? 0,
    timezone: 'Asia/Shanghai',
    panType: panType ?? 'zhuan',
    juMethod: juMethod ?? 'chaibu',
  };
  if (typeof question === 'string' && question.trim()) {
    input.question = question.trim();
  }

  try {
    const output = await calculateQimen(input);
    return new Response(JSON.stringify(output), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    console.error('[api/qimen] calculateQimen failed:', err);
    return jsonError(502, '奇门起局计算失败，请稍后重试');
  }
}
