import type { ChatRequest, ChatResponse, Language } from "./canonical-hr-contracts";

export {
  isChatErrorResponse,
  isChatSuccessResponse,
  isValidChatRequest,
  isValidLanguage,
  parseChatResponse,
  SUPPORTED_LANGUAGES,
} from "./canonical-hr-contracts";
export type {
  ChatErrorCode,
  ChatErrorResponse,
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ChatRole,
  ChatSuccessResponse,
  Language,
} from "./canonical-hr-contracts";

export type HrLanguage = Language;
export type HrChatRequest = ChatRequest;
export type HrChatResponse = ChatResponse;

export type EmployeeStatus = "active" | "on_leave" | "terminated";

export interface HrToolArguments {
  search?: string;
  department?: string;
  status?: EmployeeStatus;
  limit?: number;
  page?: number;
  daysAhead?: number;
}

export type HrToolName =
  | "getEmployeeCount"
  | "filterEmployees"
  | "getDepartmentMix"
  | "getDataQualityFlags"
  | "getUpcomingBirthdays";

export interface HrToolResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface HrRequestContext {
  subject: string;
  companyId: string;
  permissions: readonly string[];
}

export interface EmployeeFilters {
  search?: string;
  department?: string;
  status?: EmployeeStatus;
  limit?: number;
  page?: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalMatching: number;
  totalPages: number;
}

export interface PaginatedEmployees {
  employees: SafeEmployee[];
  pagination: PaginationMeta;
}

export interface SafeEmployee {
  employeeId: string;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  status: EmployeeStatus;
}

export interface EmployeeCount {
  total: number;
  active: number;
  onLeave: number;
  terminated: number;
}

export interface DepartmentCount {
  department: string;
  count: number;
}

export interface DataQualityFlag {
  employeeId: string;
  flags: Array<"MISSING_DEPARTMENT" | "MISSING_JOB_TITLE" | "MISSING_EMPLOYEE_CODE">;
}

export interface UpcomingBirthday {
  employeeId: string;
  fullName: string;
  birthdayMonthDay: string;
  daysUntil: number;
}

export interface HrDataSource {
  getEmployeeCount(context: HrRequestContext): HrToolResult<EmployeeCount>;
 filterEmployees(
    context: HrRequestContext,
    filters?: EmployeeFilters,
  ): HrToolResult<PaginatedEmployees>;
  getDepartmentMix(context: HrRequestContext): HrToolResult<DepartmentCount[]>;
  getDataQualityFlags(context: HrRequestContext): HrToolResult<DataQualityFlag[]>;
  getUpcomingBirthdays(
    context: HrRequestContext,
    daysAhead?: number,
  ): HrToolResult<UpcomingBirthday[]>;
}
