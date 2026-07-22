import type {
  ChatResponse,
  HrChatRequest,
  HrDataSource,
  HrLanguage,
  HrRequestContext,
  HrToolArguments,
  HrToolName,
} from "../contracts";
import type { HrOrchestrator } from "./hr-orchestrator";
import type { HrModelClient } from "./model-client";
import { refusalResponse, safetyRefusal, type HrRefusalReason } from "./hr-routing-safety";
import { executeHrTool } from "./hr-tool-executor";

interface ToolDecision {
  action: "tool";
  toolName: HrToolName;
  arguments: HrToolArguments;
}

interface RefuseDecision {
  action: "refuse";
  reason: HrRefusalReason;
}

interface ClarifyDecision {
  action: "clarify";
}

export type ValidatedModelDecision = ToolDecision | RefuseDecision | ClarifyDecision;

const allowedTools = new Set<HrToolName>([
  "getEmployeeCount",
  "filterEmployees",
  "getDepartmentMix",
  "getDataQualityFlags",
  "getUpcomingBirthdays",
]);
const refusalReasons = new Set<HrRefusalReason>([
  "READ_ONLY",
  "UNSAFE",
  "CROSS_COMPANY",
  "UNSUPPORTED",
]);
const argumentKeys = new Set(["search", "department", "status", "limit", "page", "daysAhead"]);
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function validString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100;
}

function validateArguments(toolName: HrToolName, value: unknown): HrToolArguments | undefined {
  if (!isObject(value) || Object.keys(value).some((key) => !argumentKeys.has(key))) return undefined;

  if (toolName === "getEmployeeCount" || toolName === "getDepartmentMix" || toolName === "getDataQualityFlags") {
    return Object.keys(value).length === 0 ? {} : undefined;
  }
  if (toolName === "getUpcomingBirthdays") {
    if (Object.keys(value).some((key) => key !== "daysAhead")) return undefined;
    if (value.daysAhead === undefined) return {};
    return Number.isInteger(value.daysAhead) && (Number(value.daysAhead) === 7 || Number(value.daysAhead) === 30)
      ? { daysAhead: Number(value.daysAhead) }
      : undefined;
  }

  if (Object.keys(value).some((key) => !["search", "department", "status", "limit", "page"].includes(key))) {
    return undefined;
  }
  const arguments_: HrToolArguments = {};
  if (value.search !== undefined) {
    if (!validString(value.search)) return undefined;
    arguments_.search = value.search.trim();
  }
  if (value.department !== undefined) {
    if (!validString(value.department)) return undefined;
    arguments_.department = value.department.trim();
  }
  if (value.status !== undefined) {
    if (value.status !== "active" && value.status !== "on_leave" && value.status !== "terminated") return undefined;
    arguments_.status = value.status;
  }
 if (value.limit !== undefined) {
    if (!Number.isInteger(value.limit) || Number(value.limit) < 1 || Number(value.limit) > 100) return undefined;
    arguments_.limit = Number(value.limit);
  }
  if (value.page !== undefined) {
    if (!Number.isInteger(value.page) || Number(value.page) < 1 || Number(value.page) > 1_000) return undefined;
    arguments_.page = Number(value.page);
  }
  return arguments_;
}

export function validateModelDecision(value: unknown): ValidatedModelDecision | undefined {
  if (!isObject(value) || typeof value.action !== "string") return undefined;
  if (value.action === "clarify") {
    return hasExactKeys(value, ["action"]) ? { action: "clarify" } : undefined;
  }
  if (value.action === "refuse") {
    if (
      !hasExactKeys(value, ["action", "reason"]) ||
      typeof value.reason !== "string" ||
      !refusalReasons.has(value.reason as HrRefusalReason)
    ) {
      return undefined;
    }
    return { action: "refuse", reason: value.reason as HrRefusalReason };
  }
  if (value.action !== "tool" || !hasExactKeys(value, ["action", "toolName", "arguments"])) {
    return undefined;
  }
  if (typeof value.toolName !== "string" || !allowedTools.has(value.toolName as HrToolName)) {
    return undefined;
  }
  const toolName = value.toolName as HrToolName;
  const arguments_ = validateArguments(toolName, value.arguments);
  return arguments_ ? { action: "tool", toolName, arguments: arguments_ } : undefined;
}

function modelFailure(language: HrLanguage): ChatResponse {
  return {
    success: false,
    message: language === "ar"
      ? "خدمة توجيه الموارد البشرية غير متاحة مؤقتاً."
      : "The HR routing service is temporarily unavailable.",
    code: "INTERNAL_ERROR",
  };
}

export class ModelHrOrchestrator implements HrOrchestrator {
  constructor(
    private readonly dataSource: HrDataSource,
    private readonly modelClient: HrModelClient,
  ) {}

  async chat(request: HrChatRequest, context: HrRequestContext): Promise<ChatResponse> {
    const language = request.language;
    const preflightRefusal = safetyRefusal(request.message);
    if (preflightRefusal) return refusalResponse(preflightRefusal, language);

    let rawDecision: unknown;
    try {
      rawDecision = await this.modelClient.route({ message: request.message, language });
    } catch {
      return modelFailure(language);
    }

    const decision = validateModelDecision(rawDecision);
    if (!decision) return refusalResponse("UNSUPPORTED", language);
    if (decision.action === "refuse") return refusalResponse(decision.reason, language);
    if (decision.action === "clarify") {
      return {
        success: true,
        reply: language === "ar"
          ? "هل يمكنك توضيح سؤال الموارد البشرية؟"
          : "Could you clarify your HR question?",
      };
    }
    return executeHrTool(this.dataSource, decision.toolName, decision.arguments, context, language);
  }
}
