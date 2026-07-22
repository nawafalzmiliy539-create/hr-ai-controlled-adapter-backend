import type {
  EmployeeFilters,
  HrChatRequest,
  HrChatResponse,
  HrDataSource,
  HrRequestContext,
  HrToolArguments,
  HrToolName,
} from "../contracts";
import type { HrOrchestrator } from "./hr-orchestrator";
import { executeHrTool } from "./hr-tool-executor";

const writePatterns = [
  /\b(?:hire|fire|terminate|dismiss|promote|approve|reject|update|edit|delete|pay|change)\b/iu,
  /(?:توظيف|فصل|إنهاء|ترقية|موافقة|اعتماد|رفض|تحديث|تعديل|حذف|دفع|تغيير)/u,
];

function selectTool(message: string): HrToolName | undefined {
  if (/(?:data\s+quality|missing\s+(?:data|fields?)|quality\s+flags?|جودة\s+البيانات|بيانات\s+ناقصة)/iu.test(message)) return "getDataQualityFlags";
  if (/(?:birthdays?|birthday|أعياد\s+الميلاد|عيد\s+ميلاد)/iu.test(message)) return "getUpcomingBirthdays";
  if (/(?:department\s+mix|by\s+department|departments?\s+breakdown|توزيع\s+الأقسام|حسب\s+القسم)/iu.test(message)) return "getDepartmentMix";
  if (/(?:filter|list|show|find|active\s+employees?|on[\s_-]+leave|terminated\s+employees?|employees?\s+in\s+|قائمة|اعرض|ابحث|في\s+إجازة|منتهي(?:ة)?\s+الخدمة|الموظف(?:ون|ين)\s+في)/iu.test(message)) return "filterEmployees";
  if (/(?:employee\s+count|headcount|how\s+many\s+employees?|عدد\s+الموظفين|كم\s+موظف)/iu.test(message)) return "getEmployeeCount";
  return undefined;
}

function argumentsFrom(message: string, toolName: HrToolName): HrToolArguments {
  if (toolName === "getUpcomingBirthdays") {
    return /\b7\s*(?:days?|يوم|أيام)/iu.test(message) ? { daysAhead: 7 } : { daysAhead: 30 };
  }
 if (toolName !== "filterEmployees") return {};
  const filters: EmployeeFilters = { limit: 25 };
  if (/\bon[\s_-]+leave\b|في\s+إجازة/iu.test(message)) filters.status = "on_leave";
  else if (/\bterminated\b|منتهي(?:ة)?\s+الخدمة/iu.test(message)) filters.status = "terminated";
  else if (/\bactive\b|النشط(?:ين|ون)?/iu.test(message)) filters.status = "active";
  const departments = ["People Operations", "Customer Success", "Finance", "Engineering", "Marketing", "Product"];
  const department = departments.find((value) => new RegExp(value.replace(" ", "\\s+"), "iu").test(message));
  if (department) filters.department = department;
  const pageMatch = message.match(/\bpage\s+(\d{1,4})\b|صفحة\s+(\d{1,4})/iu);
  if (pageMatch) {
    const page = Number(pageMatch[1] ?? pageMatch[2]);
    if (Number.isInteger(page) && page >= 1 && page <= 1_000) filters.page = page;
  }
  return filters;
}

export class MockHrOrchestrator implements HrOrchestrator {
  constructor(private readonly dataSource: HrDataSource) {}

  async chat(request: HrChatRequest, context: HrRequestContext): Promise<HrChatResponse> {
    if (writePatterns.some((pattern) => pattern.test(request.message))) {
      return {
        success: true,
        reply: request.language === "ar"
          ? "يمكنني تقديم معلومات الموارد البشرية للقراءة فقط، ولا يمكنني تنفيذ تغييرات على الموظفين."
          : "I can provide read-only HR insights only and cannot make employee changes.",
      };
    }
    const toolName = selectTool(request.message);
    if (!toolName) {
      return {
        success: true,
        reply: request.language === "ar" ? "هل يمكنك توضيح سؤال الموارد البشرية؟" : "Could you clarify your HR question?",
      };
    }
    return executeHrTool(this.dataSource, toolName, argumentsFrom(request.message, toolName), context, request.language);
  }
}
