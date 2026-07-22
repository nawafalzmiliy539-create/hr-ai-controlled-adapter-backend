/**
 * Canonical runtime contract for POST /api/hr-ai/chat.
 *
 * This file is the single source of truth. The sync script copies it into the
 * frontend and backend immediately before either project builds.
 */

export type Language = "en" | "ar";

export const SUPPORTED_LANGUAGES: readonly Language[] = ["en", "ar"];

export function isValidLanguage(value: unknown): value is Language {
  return typeof value === "string" &&
    (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

export interface ChatRequest {
  message: string;
  language: Language;
}

export function isValidChatRequest(value: unknown): value is ChatRequest {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.message === "string" &&
    candidate.message.trim().length > 0 &&
    isValidLanguage(candidate.language)
  );
}

export interface ChatSuccessResponse {
  success: true;
  reply: string;
}

export type ChatErrorCode = "VALIDATION_ERROR" | "INTERNAL_ERROR";

export interface ChatErrorResponse {
  success: false;
  message: string;
  code?: ChatErrorCode;
}

export type ChatResponse = ChatSuccessResponse | ChatErrorResponse;

export function isChatSuccessResponse(
  response: ChatResponse,
): response is ChatSuccessResponse {
  return response.success === true;
}

export function isChatErrorResponse(
  response: ChatResponse,
): response is ChatErrorResponse {
  return response.success === false;
}

export function parseChatResponse(value: unknown): ChatResponse | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;

  if (candidate.success === true && typeof candidate.reply === "string") {
    return { success: true, reply: candidate.reply };
  }

  if (candidate.success === false && typeof candidate.message === "string") {
    return {
      success: false,
      message: candidate.message,
      code: candidate.code === "VALIDATION_ERROR"
        ? "VALIDATION_ERROR"
        : "INTERNAL_ERROR",
    };
  }

  return null;
}

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
}
