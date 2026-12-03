/**
 * Precomputed offline Sample-mode output per language (I18N-05 / AI_SPEC
 * "Sample mode"): explanations, verdict lines and letter openings that contain
 * only verified fixture-F figures. No model call, works offline in every
 * supported language.
 */
import { formatSenToRM } from "@safemonth/ai";

// Fixture F baseline: Dec 90000 green, Jan 20000 amber, Feb 20000 amber,
// Mar 90000 green, Apr onward 150000 green, totalCostSen 380000.
const TOTAL_RM = formatSenToRM(380000); // RM 3,800.00
const NET_DEC_RM = formatSenToRM(90000); // RM 900.00
const NET_JAN_RM = formatSenToRM(20000); // RM 200.00

export const SAMPLE_VERDICT_EXPLANATIONS: Record<
  "en" | "ms" | "zh" | "ta",
  string
> = {
  en: `Your plan payments total ${TOTAL_RM}. January and February stay tight at ${NET_JAN_RM} net, while December recovers to ${NET_DEC_RM}.`,
  ms: `Jumlah bayaran rancangan anda ${TOTAL_RM}. Januari dan Februari kekal ketat pada ${NET_JAN_RM} baki, manakala Disember pulih kepada ${NET_DEC_RM}.`,
  zh: `您的计划还款合计 ${TOTAL_RM}。一月和二月结余保持在 ${NET_JAN_RM}，较为紧张；十二月回升至 ${NET_DEC_RM}。`,
  ta: `உங்கள் திட்டக் கட்டணங்கள் மொத்தம் ${TOTAL_RM}. ஜனவரி மற்றும் பிப்ரவரி ${NET_JAN_RM} மீதியுடன் இறுக்கமாக உள்ளன; டிசம்பர் ${NET_DEC_RM} ஆக மீள்கிறது.`,
};

export const SAMPLE_LETTER_OPENINGS: Record<"en" | "ms" | "zh" | "ta", string> = {
  en: `Dear Customer Support Team, I am writing to request a temporary instalment restructuring plan (total commitments ${TOTAL_RM}).`,
  ms: `Kepada Pasukan Sokongan Pelanggan, saya memohon pelan penyusunan ansuran sementara (jumlah komitmen ${TOTAL_RM}).`,
  zh: `尊敬的客户服务团队，我希望申请临时分期重组计划（总承诺 ${TOTAL_RM}）。`,
  ta: `வாடிக்கையாளர் ஆதரவு குழுவிற்கு, தற்காலிக தவணை மறுசீரமைப்புத் திட்டத்தைக் கோருகிறேன் (மொத்த கடமைகள் ${TOTAL_RM}).`,
};

export const SAMPLE_FIX_TEMPLATE_PREFIXES: Record<
  "en" | "ms" | "zh" | "ta",
  string
> = {
  en: "No verified fix removes all red months",
  ms: "Tiada pembetulan disahkan membuang semua bulan merah",
  zh: "没有经验证的修复",
  ta: "சரிபார்க்கப்பட்ட தீர்வு இல்லை",
};
