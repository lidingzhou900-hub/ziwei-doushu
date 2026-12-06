import { calculateMeihua } from 'taibu-core/meihua';
import type { MeihuaInput } from 'taibu-core/meihua';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

// date 须为 'YYYY-MM-DDTHH:MM'（当地时间），且为真实存在的日期时间
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function isValidDateTime(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [, y, mo, d, h, mi] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  if (month < 1 || month > 12 || hour > 23 || minute > 59) return false;
  const dt = new Date(year, month - 1, day, hour, minute);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day &&
    dt.getHours() === hour &&
    dt.getMinutes() === minute
  );
}

export async function POST(req: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, '请求体不是合法的 JSON');
  }
  if (!isRecord(body)) {
    return jsonError(400, '请求体格式错误，需要 {question, date, method, numbers?}');
  }

  const { question, date, method, numbers } = body;

  if (typeof question !== 'string' || question.trim().length === 0) {
    return jsonError(400, '请填写占问事项 question');
  }
  if (typeof date !== 'string' || !isValidDateTime(date)) {
    return jsonError(400, '起卦时间 date 格式不正确，应为 YYYY-MM-DDTHH:MM');
  }

  const resolvedMethod = method === undefined ? 'time' : method;
  if (resolvedMethod !== 'time' && resolvedMethod !== 'number_pair') {
    return jsonError(400, '起卦方式 method 仅支持 time（时间起卦）或 number_pair（报数起卦）');
  }

  let resolvedNumbers: number[] | undefined;
  if (resolvedMethod === 'number_pair') {
    if (
      !Array.isArray(numbers) ||
      numbers.length !== 2 ||
      numbers.some((n) => typeof n !== 'number' || !Number.isFinite(n))
    ) {
      return jsonError(400, '报数起卦需要提供两个数字 numbers，例如 [3, 8]');
    }
    resolvedNumbers = numbers as number[];
  }

  const input: MeihuaInput = {
    question: question.trim(),
    date,
    method: resolvedMethod,
    ...(resolvedNumbers ? { numbers: resolvedNumbers } : {}),
  };

  let result;
  try {
    result = calculateMeihua(input);
  } catch (err) {
    console.error('[api/meihua] calculateMeihua failed:', err);
    return jsonError(502, '梅花起卦计算失败，请稍后重试');
  }

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
