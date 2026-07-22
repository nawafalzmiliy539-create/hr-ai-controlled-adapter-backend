import { HttpException, HttpStatus } from "@nestjs/common";
import type { ChatErrorCode, HrLanguage } from "./contracts";

export interface BilingualMessage {
  en: string;
  ar: string;
}

export class HrSafeException extends HttpException {
  constructor(
    readonly code: ChatErrorCode,
    readonly safeMessage: BilingualMessage,
    status: HttpStatus,
    readonly language: HrLanguage,
  ) {
    super(code, status);
  }
}

export function requestLanguage(headers: Record<string, unknown>, body?: unknown): HrLanguage {
  if (
    typeof body === "object" &&
    body !== null &&
    "language" in body &&
    (body as { language?: unknown }).language === "ar"
  ) {
    return "ar";
  }
  return typeof headers["accept-language"] === "string" &&
    headers["accept-language"].toLowerCase().startsWith("ar")
    ? "ar"
    : "en";
}

export const SAFE_MESSAGES = {
  unauthorized: { en: "Authentication is required.", ar: "المصادقة مطلوبة." },
  forbidden: {
    en: "You do not have permission to access HR insights.",
    ar: "ليس لديك صلاحية للوصول إلى معلومات الموارد البشرية.",
  },
  companyScope: {
    en: "Company scope must be resolved by the server.",
    ar: "يجب أن يحدد الخادم نطاق الشركة.",
  },
  validation: {
    en: "The request must include a non-empty message and language en or ar.",
    ar: "يجب أن يتضمن الطلب رسالة غير فارغة وأن تكون اللغة en أو ar.",
  },
  required: { en: "message is required.", ar: "الرسالة مطلوبة." },
  string: { en: "message must be a string.", ar: "يجب أن تكون الرسالة نصًا." },
  empty: { en: "message must not be empty.", ar: "يجب ألا تكون الرسالة فارغة." },
  whitespace: {
    en: "message must not contain only whitespace.",
    ar: "يجب ألا تحتوي الرسالة على مسافات فقط.",
  },
  tooLong: {
    en: "message exceeds the maximum length.",
    ar: "تتجاوز الرسالة الحد الأقصى للطول.",
  },
  language: {
    en: "language must be either en or ar.",
    ar: "يجب أن تكون اللغة en أو ar.",
  },
  unexpected: {
    en: "The request contains an unsupported field.",
    ar: "يحتوي الطلب على حقل غير مدعوم.",
  },
  malformed: { en: "Malformed JSON request.", ar: "طلب JSON غير صالح." },
  tooLarge: { en: "Request body is too large.", ar: "حجم الطلب كبير جدًا." },
  timeout: { en: "The request timed out.", ar: "انتهت مهلة الطلب." },
  notFound: { en: "Route not found.", ar: "المسار غير موجود." },
  general: { en: "An error occurred. Please try again.", ar: "حدث خطأ. يرجى المحاولة مرة أخرى." },
} satisfies Record<string, BilingualMessage>;
