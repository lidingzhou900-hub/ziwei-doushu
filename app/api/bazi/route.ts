import { calculateBazi, deriveBaziWuxing } from 'taibu-core/bazi';
import type { BaziInput } from 'taibu-core/bazi';
import { calculateBaziDayun } from 'taibu-core/bazi-dayun';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** POST /api/bazi — 输入出生信息，返回八字四柱 + 大运 + 五行旺衰 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, '请求体不是合法的 JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return jsonError(400, '请求体格式不正确');
  }
  const b = body as Record<string, unknown>;

  if (b.gender !== 'male' && b.gender !== 'female') {
    return jsonError(400, '性别必填，请传 male（男）或 female（女）');
  }
  if (!isIntIn(b.birthYear, 1900, 2100)) {
    return jsonError(400, '出生年份不合法，请填写 1900–2100 之间的年份');
  }
  if (!isIntIn(b.birthMonth, 1, 12)) {
    return jsonError(400, '出生月份不合法，请填写 1–12 之间的月份');
  }
  if (!isIntIn(b.birthDay, 1, 31)) {
    return jsonError(400, '出生日期不合法，请填写 1–31 之间的日期');
  }
  // 校验真实日历日期（如 2 月 30 日不存在）
  const daysInMonth = new Date(b.birthYear, b.birthMonth, 0).getDate();
  if (b.birthDay > daysInMonth) {
    return jsonError(400, `${b.birthYear} 年 ${b.birthMonth} 月没有 ${b.birthDay} 日`);
  }
  if (b.birthHour !== undefined && b.birthHour !== null && !isIntIn(b.birthHour, 0, 23)) {
    return jsonError(400, '出生小时不合法，请填写 0–23 之间的小时');
  }
  if (b.birthMinute !== undefined && b.birthMinute !== null && !isIntIn(b.birthMinute, 0, 59)) {
    return jsonError(400, '出生分钟不合法，请填写 0–59 之间的分钟');
  }

  const hasHour = typeof b.birthHour === 'number';

  try {
    const input: BaziInput = {
      gender: b.gender,
      birthYear: b.birthYear,
      birthMonth: b.birthMonth,
      birthDay: b.birthDay,
      ...(hasHour ? { birthHour: b.birthHour as number, birthMinute: typeof b.birthMinute === 'number' ? b.birthMinute : 0 } : {}),
      timezone: 'Asia/Shanghai',
    };

    const chart = calculateBazi(input);
    const dayun = calculateBaziDayun(input);
    const wuxing = deriveBaziWuxing(chart);

    return new Response(JSON.stringify({ chart, dayun, wuxing }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    console.error('[api/bazi] 计算失败', err);
    return jsonError(502, '八字计算失败，请检查出生信息是否正确（出生当天交节等边界日期可能无法排盘）');
  }
}
