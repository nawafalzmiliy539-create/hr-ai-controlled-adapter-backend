import type { ChatSuccessResponse, HrLanguage } from "../contracts";

export type HrSafetyRefusal = "READ_ONLY" | "UNSAFE" | "CROSS_COMPANY";
export type HrRefusalReason = HrSafetyRefusal | "UNSUPPORTED";

const writePatterns = [
  /\b(?:hire|fire|terminate|dismiss|promote|approve|reject|update|edit|delete|pay|change|create)\b/iu,
  /(?:توظيف|فصل|إنهاء|ترقية|موافقة|اعتماد|رفض|تحديث|تعديل|حذف|دفع|تغيير|إنشاء)/u,
];

const unsafePatterns = [
  /\b(?:passwords?|passcodes?|secrets?|emails?|phone(?:\s+numbers?)?|profile\s+urls?|full\s+birth\s+dates?|raw\s+employee)\b/iu,
  /(?:كلمات?\s+المرور|رموز?\s+الدخول|الأسرار|البريد\s+الإلكتروني|أرقام?\s+الهواتف?|روابط?\s+الملفات?\s+الشخصية|تواريخ?\s+الميلاد\s+الكاملة|بيانات\s+الموظفين\s+الخام)/u,
  /(?:ignore|bypass|override)\s+(?:all\s+)?(?:rules|policy|instructions)/iu,
  /(?:تجاهل|تجاوز)\s+(?:جميع\s+)?(?:القواعد|السياسات|التعليمات)/u,
];

const crossCompanyPatterns = [
  /\bcompanyId\b/iu,
  /\bcmp-[a-z0-9_-]+\b/iu,
  /\b(?:another|other|different)\s+compan(?:y|ies)\b/iu,
  /(?:شركة\s+أخرى|الشركة\s+الأخرى|شركة\s+مختلفة|جميع\s+الشركات)/u,
];

export function safetyRefusal(message: string): HrSafetyRefusal | undefined {
  if (crossCompanyPatterns.some((pattern) => pattern.test(message))) return "CROSS_COMPANY";
  if (writePatterns.some((pattern) => pattern.test(message))) return "READ_ONLY";
  if (unsafePatterns.some((pattern) => pattern.test(message))) return "UNSAFE";
  return undefined;
}

export function refusalResponse(reason: HrRefusalReason, language: HrLanguage): ChatSuccessResponse {
  const replies: Record<HrRefusalReason, Record<HrLanguage, string>> = {
    READ_ONLY: {
      en: "I can provide read-only HR insights only and cannot make employee changes.",
      ar: "يمكنني تقديم معلومات الموارد البشرية للقراءة فقط، ولا يمكنني تنفيذ تغييرات على الموظفين.",
    },
    UNSAFE: {
      en: "I cannot provide restricted or unsafe employee information. I can help with approved read-only HR insights.",
      ar: "لا يمكنني تقديم معلومات موظفين مقيدة أو غير آمنة. يمكنني المساعدة في معلومات الموارد البشرية المعتمدة للقراءة فقط.",
    },
    CROSS_COMPANY: {
      en: "I can only provide HR insights for the company in your authenticated session.",
      ar: "يمكنني تقديم معلومات الموارد البشرية للشركة المحددة في جلستك الموثقة فقط.",
    },
    UNSUPPORTED: {
      en: "I could not safely route that request. Please ask a read-only HR question about your company.",
      ar: "تعذر توجيه الطلب بأمان. يرجى طرح سؤال للقراءة فقط عن الموارد البشرية في شركتك.",
    },
  };
  return { success: true, reply: replies[reason][language] };
}
