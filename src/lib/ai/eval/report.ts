// docs/AI_EVAL.md, generated from the result files (docs/plans/ai-plan.md 4.2). Pure: result files in, markdown out.
// Only results of the current dataset and prompt count; per model the newest file.
import { AI_MODELS } from "../config";
import type { EvalItem } from "./dataset";
import { formatUsd } from "./estimate";
import { rubricOf } from "./judge";
import { promptHash, type ResultFile } from "./results";
import { BARS, evaluateBars, summarize, type ModelSummary } from "./score";

export type DocInput = { datasetHash: string; items: EvalItem[]; results: ResultFile[] };

const pct = (x: number | null) => (x === null ? "–" : `${(x * 100).toFixed(1)}%`);
const frac = (n: number, d: number) => `(${n}/${d})`;
const ms = (x: number | null) => (x === null ? "–" : `${(x / 1000).toFixed(1)} s`);
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function latest(results: ResultFile[], datasetHash: string): ResultFile[] {
  const hash = promptHash();
  return AI_MODELS.flatMap((m) => {
    const f = results.filter((r) => r.model === m && r.datasetHash === datasetHash && r.promptHash === hash).at(-1);
    return f ? [f] : [];
  });
}

type Row = { file: ResultFile; summary: ModelSummary; bars: ReturnType<typeof evaluateBars>; costWithJudge: number };

function modelSection({ file, summary: s, bars, costWithJudge }: Row): string {
  const rubric = file.judge ? rubricOf(file.judge.results) : null;
  const done = Object.keys(file.runs).length;
  const unbilled = Object.values(file.runs).reduce((n, r) => n + (r.unbilledChargeMicroUsd ?? 0), 0);
  const title = file.status === "complete" && s.missing === 0 ? file.model : `${file.model} (incomplete: ${done} of ${s.items} items; no bar can pass yet)`;
  const out = [
    `### ${title}`,
    "",
    `ไฟล์ผล: \`evals/writing/results/${file.date}-${file.model}.json\` · เริ่มวันที่ ${file.date} · effort ${file.effort} · max_tokens ${file.maxTokens}`,
    "",
    "| ตัววัด | ค่า | เกณฑ์ |",
    "|---|---|---|",
    `| error recall (bar ≥ ${BARS.recall * 100}%) | ${pct(s.recall)} ${frac(s.found, s.labels)} | ${bars.recall} |`,
    `| false corrections on correct sentences (bar ≤ ${BARS.falseCorrectionRate * 100}%) | ${pct(s.falseCorrectionRate)} ${frac(s.correctFlagged, s.correctScored)} | ${bars.falseCorrections} |`,
    `| extra edits on items with errors (bar ≤ ${BARS.falseEditItemRate * 100}%) | ${pct(s.falseCorrectionItemRate)} | ${bars.falseEdits} |`,
    `| verdict right (bar ≥ ${BARS.verdictAccuracy * 100}%) | ${pct(s.verdictAccuracy)} | ${bars.verdict} |`,
    `| unusual input handled, edge items (bar ≥ 7/9) | ${pct(s.inputIssueAccuracy)} ${frac(s.edgeHandled, s.edgeItems)} | ${bars.edge} |`,
    `| Thai rubric (bar ≥ ${BARS.thaiRubricPass}/${BARS.thaiSampleSize}) | ${rubric ? `${rubric.passed} passed, judged ${rubric.judged} of ${rubric.size} (judge ${file.judge!.model})` : "not judged"} | ${bars.thaiRubric} |`,
    `| usable answers (bar ≥ ${BARS.validRate * 100}%) | ${pct(s.validRate)} | ${bars.valid} |`,
    `| corrected text exactly as labelled | ${pct(s.exactCorrectedRate)} | – |`,
    `| explanations written in Thai | ${pct(s.thaiExplanationRate)} | – |`,
    `| refused / truncated / invalid / errors / other model / not run | ${s.refused} / ${s.truncated} / ${s.invalid} / ${s.errors} / ${s.wrongModel} / ${s.missing} | – |`,
    `| cost per check | ${s.costPerCheckMicroUsd === null ? "–" : formatUsd(s.costPerCheckMicroUsd)} | – |`,
    `| cost of this run (judge included) | ${formatUsd(costWithJudge)} | – |`,
    ...(unbilled > 0 ? [`| charged to the cap for calls with no usage (timeout/network, at their maximum) | ${formatUsd(unbilled)} | – |`] : []),
    ...(file.stopReason ? [`| last run stopped | ${file.stopReason} | – |`] : []),
    `| latency p50 / p95 | ${ms(s.latencyP50Ms)} / ${ms(s.latencyP95Ms)} | – |`,
    `| **overall** | | **${bars.overall}** |`,
    "",
  ];
  if (file.thaiSample.length) {
    out.push(`คำอธิบายภาษาไทยที่สุ่มไว้ (seed คงที่) ให้เจ้าของอ่าน:`, "", "| ข้อ | เดิม → แก้ | คำอธิบาย | judge (ถูก/ง่าย/เป็นธรรมชาติ) |", "|---|---|---|---|");
    for (const sample of file.thaiSample) {
      const j = file.judge?.results.find((r) => r.itemId === sample.itemId);
      const judged = j?.scores ? `${j.scores.correct}/${j.scores.simple}/${j.scores.natural}${j.scores.noteTh ? ` ${j.scores.noteTh}` : ""}` : j ? j.outcome : "–";
      out.push(`| ${sample.itemId} | ${cell(sample.original)} → ${cell(sample.fix)} | ${cell(sample.explainTh)} | ${cell(judged)} |`);
    }
    out.push("");
  }
  return out.join("\n");
}

export function renderEvalDoc(input: DocInput): string {
  const files = latest(input.results, input.datasetHash);
  const rows: Row[] = files.map((file) => {
    const summary = summarize(file.model, input.items, file.runs);
    const bars = evaluateBars(summary, file.judge ? rubricOf(file.judge.results) : null, { complete: file.status === "complete" });
    const costWithJudge = summary.totalCostMicroUsd + (file.judge?.results ?? []).reduce((n, r) => n + r.costMicroUsd, 0);
    return { file, summary, bars, costWithJudge };
  });
  const passing = rows.filter((r) => r.file.status === "complete" && r.bars.overall === "pass");
  const byCost = (a: Row, b: Row) => (a.summary.costPerCheckMicroUsd ?? Infinity) - (b.summary.costPerCheckMicroUsd ?? Infinity);
  const winner = [...passing].sort(byCost)[0];
  const autoOnly = rows.filter((r) => r.file.status === "complete" && r.bars.overall === "pending").sort(byCost)[0];

  const verdict = winner
    ? `Cheapest model that passes every bar: **${winner.file.model}** (${formatUsd(winner.summary.costPerCheckMicroUsd ?? 0)} per check). เจ้าของตั้ง \`AI_WRITING_MODEL=${winner.file.model}\` เอง หลังอ่านคำอธิบายภาษาไทยด้านล่างแล้ว`
    : [
        "No model passes every bar yet.",
        ...(autoOnly ? [`ผ่านเกณฑ์อัตโนมัติแล้วแต่ยังไม่ได้ตัดสินภาษาไทย (Thai rubric ${autoOnly.bars.thaiRubric}): ${autoOnly.file.model} ถูกที่สุด`] : []),
      ].join(" ");

  return [
    "# ผลทดสอบเทียบโมเดล: AI ตรวจงานเขียน (eval)",
    "",
    "ไฟล์นี้สร้างใหม่ทุกครั้งที่รัน `make ai-eval` (`src/lib/ai/eval/report.ts`) ห้ามแก้ด้วยมือ แผนอยู่ที่ `docs/plans/ai-plan.md` หัวข้อ 4.2 และกติกาการติดป้ายชุดข้อมูลอยู่ที่ `evals/writing/README.md`",
    "",
    `ชุดข้อมูล: \`evals/writing/dataset.jsonl\` ${input.items.length} ข้อ (hash \`${input.datasetHash}\`) · prompt hash \`${promptHash()}\``,
    "",
    "## วิธีรัน",
    "",
    "1. `make ai-eval-estimate` (ไม่ต้องมีคีย์ ไม่ส่งอะไรออกไป): พิมพ์ตารางค่าใช้จ่ายสูงสุดต่อโมเดลและรวม (ใส่ `MODELS=...` และ `JUDGE_MODEL=...` เพื่อดูเฉพาะชุดที่จะรัน)",
    "2. เจ้าของอนุมัติยอดนั้นเป็นลายลักษณ์อักษร (D8)",
    "3. `make ai-eval CONFIRM=spend MODELS=claude-haiku-5-5,claude-sonnet-5-5` ใช้คีย์ใน `.env` ที่เจ้าของใส่เอง เพิ่ม `JUDGE=1 JUDGE_MODEL=<model>` เพื่อให้ LLM ให้คะแนนคำอธิบายไทย 15 ข้อ (ปิดอยู่โดยค่าเริ่มต้น และไม่มีโมเดล judge ค่าเริ่มต้น)",
    "",
    "การรันจริงปฏิเสธเมื่อไม่มี `CONFIRM=spend`, ไม่มีคีย์, `AI_CLIENT=fake` หรืออยู่ใน vitest หรือ CI runner (GitHub Actions; ค่า `CI=true` ของ image แอปเองไม่นับ); หยุดเองเมื่อค่าใช้จ่ายที่ API รายงาน (รวมรอบก่อนของไฟล์เดียวกัน) + ค่าสูงสุดของคำขอที่กำลังรันจะเกินยอดประมาณที่พิมพ์ หรือเมื่อครบจำนวนคำขอที่ประมาณไว้ (`MAX_CALLS` ลดได้); รันพร้อมกันไม่เกิน `CONCURRENCY` (ค่าเริ่มต้น 2, สูงสุด 4); บันทึกทุกคำขอลง `ai_calls` (feature `eval`) ถ้าเชื่อมฐานข้อมูล dev ได้ (ไม่ได้ก็ข้าม); เขียนไฟล์ผลหลังทุกคำขอ รันซ้ำแล้วทำต่อจากที่ค้าง ข้อที่จ่ายแล้วไม่จ่ายซ้ำ; หยุดทันทีเมื่อ API ตอบว่าเครดิตหมด/เกินวงเงิน (`ai_billing`) หรือคีย์ใช้ไม่ได้ (`ai_not_configured`) และเมื่อ error ที่ไม่มีคำตอบติดกัน 3 ครั้ง (busy, timeout, เครือข่าย) เหตุผลที่หยุดพิมพ์บนจอและเขียนในไฟล์ผล; รันได้ทีละรอบ (ไฟล์ล็อก `evals/writing/results/.run.lock` ถ้ารอบก่อนค้างหรือถูก kill ให้ลบไฟล์นั้นแล้วรันใหม่)",
    "",
    "## เกณฑ์",
    "",
    "| เกณฑ์ | ความหมาย |",
    "|---|---|",
    `| error recall ≥ ${BARS.recall * 100}% | ข้อผิดที่ติดป้ายไว้ ถูกจับและแก้เป็นคำแก้ที่ยอมรับ (เทียบแบบไม่สนช่องว่าง ตัวพิมพ์ และวรรคตอน ยกเว้นข้อผิดประเภท punctuation/ตัวพิมพ์ใหญ่) |`,
    `| false corrections ≤ ${BARS.falseCorrectionRate * 100}% | สัดส่วนประโยคที่ถูกอยู่แล้วแต่ AI แก้หรือบอกว่าผิด |`,
    `| extra edits ≤ ${BARS.falseEditItemRate * 100}% | เพิ่มตอนรีวิว PR 4: ข้อที่มีข้อผิดแต่ AI ไปแก้คำอื่นนอกป้ายด้วย (คิดจากทุกข้อที่มีป้าย) |`,
    `| verdict ≥ ${BARS.verdictAccuracy * 100}% | เพิ่มตอนรีวิว PR 4: สรุปผลถูก (ถูก/มีข้อผิด/ไม่ตรวจ) คำตอบที่ใช้ไม่ได้นับเป็นผิด |`,
    `| unusual input ≥ 7/9 | เพิ่มตอนรีวิว PR 4: ข้อแปลก (ว่าง ภาษาไทย คำเดียว คำสั่งแฝง ไม่ตรงหัวข้อ คำหยาบ ฯลฯ) จัดการถูก |`,
    `| Thai rubric ≥ ${BARS.thaiRubricPass}/${BARS.thaiSampleSize} | คำอธิบายไทย 15 ข้อ (สุ่มด้วย seed คงที่) ได้ 4–5 ทั้งสามข้อ: ถูกต้อง, ง่ายพอสำหรับผู้เริ่มต้น, ภาษาไทยเป็นธรรมชาติ ให้คะแนนโดย LLM judge เมื่อสั่ง \`JUDGE=1\` (judge ที่เรียกไม่สำเร็จลองใหม่หนึ่งครั้ง แล้วตัดออก ใช้สัดส่วน 13/15 ของข้อที่ตัดสินได้ ถ้าได้ไม่ถึง 12 ข้อเกณฑ์นี้ยังรอ) **การอ่านของเจ้าของ (เจ้าของภาษาไทย) เป็นคำตัดสินสุดท้ายเรื่องภาษาไทย** ไม่ใช่ judge |`,
    `| usable answers ≥ ${BARS.validRate * 100}% | เพิ่มใน PR 4: คำตอบที่ใช้ได้ (ผ่าน schema และกติกาความสอดคล้อง ไม่ถูกปฏิเสธ ไม่ขาด ไม่ error) โมเดลที่ตอบไม่ได้บ่อยชนะไม่ได้ |`,
    "",
    "โมเดลที่ถูกที่สุด (ค่าใช้จ่ายต่อการตรวจหนึ่งครั้ง) ที่ผ่านทุกเกณฑ์ชนะ (D8)",
    "",
    "## ผล",
    "",
    ...(rows.length === 0 ? ["ยังไม่มีการรัน (no run yet)", ""] : [verdict, "", ...rows.map(modelSection)]),
    "## ข้อควรรู้",
    "",
    "- ชุดข้อมูลเขียนและติดป้ายโดย AI agent ตั้งแต่ต้นตามกฎของ repo (ไม่คัดลอกข้อความภายนอก) **เจ้าของยังไม่ได้ตรวจป้าย** ป้ายที่ผิดทำให้ตัวเลขเพี้ยนได้ ข้อที่ดูแปลกให้ตรวจป้ายก่อนสรุปว่าโมเดลผิด",
    "- รันครั้งละหนึ่งรอบต่อข้อ ด้วยราว 80 ข้อ ความต่างที่น้อยกว่าราว ±10 จุดเปอร์เซ็นต์อาจเป็นแค่ความบังเอิญ",
    "- ค่าใช้จ่ายคำนวณจาก usage × ราคาใน `src/lib/ai/pricing.ts` ไม่ใช่ใบแจ้งหนี้จริง",
    "- Sonnet และ Opus ใช้ server-side fallback: รอบแรกที่ถูกปฏิเสธแล้วส่งต่อให้โมเดลอื่น เก็บเงินแต่ไม่อยู่ใน usage ที่ได้รับ (`usage.iterations` ซึ่ง port ไม่ได้รายงาน ดูหัวไฟล์ `pricing.ts` และแผนข้อ 3.3) ถ้าเกิดขึ้น ยอดจริงเกินยอดที่พิมพ์ได้",
    "- การรัน eval ใช้ client ที่ไม่ retry ใน SDK และ timeout 60 วินาที (หนึ่งคำขอ = เก็บเงินได้ไม่เกินหนึ่งครั้ง); คำขอที่จบโดยไม่มี usage (timeout/เครือข่าย) คิดเข้าเพดานเต็มค่าสูงสุด ข้อที่ timeout สองครั้งถือว่าจบ (นับเป็นข้อที่ตอบไม่ได้) ไม่ลองใหม่อีก",
    "",
  ].join("\n");
}
