import type { HrChatRequest, HrChatResponse, HrRequestContext } from "../contracts";

export interface HrOrchestrator {
  chat(request: HrChatRequest, context: HrRequestContext): Promise<HrChatResponse>;
}
