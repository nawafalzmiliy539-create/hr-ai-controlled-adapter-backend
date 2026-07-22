import type {
  ChatResponse,
  DataQualityFlag,
  DepartmentCount,
  EmployeeCount,
  HrDataSource,
  HrLanguage,
  HrRequestContext,
  HrToolArguments,
  HrToolName,
  HrToolResult,
  PaginatedEmployees,
  UpcomingBirthday,
} from "../contracts";

function failure(language: HrLanguage): ChatResponse {
  return {
    success: false,
    message: language === "ar"
      ? "حدث خطأ. يرجى المحاولة مرة أخرى."
      : "An error occurred. Please try again.",
    code: "INTERNAL_ERROR",
  };
}

function dataOrFailure<T>(result: HrToolResult<T>, language: HrLanguage): T | ChatResponse {
  return result.success && result.data !== undefined ? result.data : failure(language);
}

function isResponse(value: unknown): value is ChatResponse {
  return typeof value === "object" && value !== null && "success" in value;
}

function formatCount(data: EmployeeCount, language: HrLanguage): string {
  return language === "ar"
    ? `عدد الموظفين في شركتك هو ${data.total}: ${data.active} نشط، و${data.onLeave} في إجازة، و${data.terminated} منتهي الخدمة.`
    : `Your company has ${data.total} employees: ${data.active} active, ${data.onLeave} on leave, and ${data.terminated} terminated.`;
}

function formatEmployees(data: PaginatedEmployees, language: HrLanguage): string {
  const { employees, pagination } = data;
  if (employees.length === 0) {
    return language === "ar" ? "لم يتم العثور على نتائج مطابقة." : "No matching results were found.";
  }
  const names = employees.map((employee) => employee.fullName).join(", ");
  const pageInfo = language === "ar"
    ? `الصفحة ${pagination.page} من ${pagination.totalPages} (إجمالي المطابقات: ${pagination.totalMatching})`
    : `page ${pagination.page} of ${pagination.totalPages} (${pagination.totalMatching} total matches)`;
  return language === "ar"
    ? `تم العثور على ${employees.length} موظف في ${pageInfo}: ${names}.`
    : `Found ${employees.length} employees on ${pageInfo}: ${names}.`;
}

function formatDepartments(data: DepartmentCount[], language: HrLanguage): string {
  const mix = data.map((item) => `${item.department}: ${item.count}`).join(", ");
  return language === "ar"
    ? `توزيع الأقسام في شركتك: ${mix}.`
    : `Department mix for your company: ${mix}.`;
}

function formatFlags(data: DataQualityFlag[], language: HrLanguage): string {
  if (data.length === 0) {
    return language === "ar"
      ? "لم يتم العثور على مشكلات في جودة البيانات."
      : "No data-quality issues were found.";
  }
  const summary = data.map((item) => `${item.employeeId}: ${item.flags.join("+")}`).join(", ");
  return language === "ar"
    ? `تم العثور على ${data.length} سجلات تحتاج إلى مراجعة: ${summary}.`
    : `Found ${data.length} records needing review: ${summary}.`;
}

function formatBirthdays(data: UpcomingBirthday[], language: HrLanguage): string {
  if (data.length === 0) {
    return language === "ar"
      ? "لا توجد أعياد ميلاد قادمة في الفترة المحددة."
      : "No upcoming birthdays were found in the selected period.";
  }
  const summary = data
    .map((item) => `${item.fullName} (${item.birthdayMonthDay}, ${item.daysUntil} ${language === "ar" ? "يوم" : "days"})`)
    .join(", ");
  return language === "ar"
    ? `أعياد الميلاد القادمة: ${summary}.`
    : `Upcoming birthdays: ${summary}.`;
}

export async function executeHrTool(
  dataSource: HrDataSource,
  toolName: HrToolName,
  arguments_: HrToolArguments,
  context: HrRequestContext,
  language: HrLanguage,
): Promise<ChatResponse> {
  try {
    switch (toolName) {
      case "getEmployeeCount": {
        const data = dataOrFailure(dataSource.getEmployeeCount(context), language);
        return isResponse(data) ? data : { success: true, reply: formatCount(data, language) };
      }
     case "filterEmployees": {
        const data = dataOrFailure(dataSource.filterEmployees(context, {
          search: arguments_.search,
          department: arguments_.department,
          status: arguments_.status,
          limit: arguments_.limit,
          page: arguments_.page,
        }), language);
        return isResponse(data) ? data : { success: true, reply: formatEmployees(data, language) };
      }
      case "getDepartmentMix": {
        const data = dataOrFailure(dataSource.getDepartmentMix(context), language);
        return isResponse(data) ? data : { success: true, reply: formatDepartments(data, language) };
      }
      case "getDataQualityFlags": {
        const data = dataOrFailure(dataSource.getDataQualityFlags(context), language);
        return isResponse(data) ? data : { success: true, reply: formatFlags(data, language) };
      }
      case "getUpcomingBirthdays": {
        const data = dataOrFailure(
          dataSource.getUpcomingBirthdays(context, arguments_.daysAhead),
          language,
        );
        return isResponse(data) ? data : { success: true, reply: formatBirthdays(data, language) };
      }
    }
  } catch {
    return failure(language);
  }
}
