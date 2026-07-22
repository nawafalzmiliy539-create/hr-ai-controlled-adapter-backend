import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { isValidChatRequest } from "./canonical-hr-contracts";
import type { ChatResponse } from "./canonical-hr-contracts";
import { HR_MAX_MESSAGE_LENGTH, type HrConfig } from "./config";
import type { AuthenticatedHrRequest } from "./auth/hr-auth.guard";
import { HrAuthGuard } from "./auth/hr-auth.guard";
import type { HrOrchestrator } from "./ai/hr-orchestrator";
import { HR_CONFIG, HR_ORCHESTRATOR } from "./tokens";
import { HrSafeException, requestLanguage, SAFE_MESSAGES } from "./safe-errors";

@Controller()
export class HrAiController {
  constructor(
    @Inject(HR_ORCHESTRATOR) private readonly orchestrator: HrOrchestrator,
    @Inject(HR_CONFIG) private readonly config: HrConfig,
  ) {}

  @Get("health")
  health(): object {
    return {
      success: true,
      status: "ok",
      service: "standalone-hr-ai",
      mode: this.config.provider,
    };
  }

  @Post("api/hr-ai/chat")
  @HttpCode(HttpStatus.OK)
  @UseGuards(HrAuthGuard)
  async chat(@Body() body: unknown, @Req() request: AuthenticatedHrRequest): Promise<ChatResponse> {
    const fallbackLanguage = requestLanguage(request.headers, body);
    if (
      typeof body === "object" &&
      body !== null &&
      Object.prototype.hasOwnProperty.call(body, "companyId")
    ) {
      throw new HrSafeException(
        "VALIDATION_ERROR",
        SAFE_MESSAGES.validation,
        HttpStatus.BAD_REQUEST,
        fallbackLanguage,
      );
    }
    if (!isValidChatRequest(body)) {
      throw new HrSafeException(
        "VALIDATION_ERROR",
        SAFE_MESSAGES.validation,
        HttpStatus.BAD_REQUEST,
        fallbackLanguage,
      );
    }
    if (body.message.length > HR_MAX_MESSAGE_LENGTH) {
      throw new HrSafeException(
        "VALIDATION_ERROR",
        SAFE_MESSAGES.tooLong,
        HttpStatus.BAD_REQUEST,
        body.language,
      );
    }
    if (!request.hrContext) {
      throw new HrSafeException("INTERNAL_ERROR", SAFE_MESSAGES.unauthorized, HttpStatus.UNAUTHORIZED, fallbackLanguage);
    }

    const response = await this.orchestrator.chat(
      { message: body.message, language: body.language },
      request.hrContext,
    );
    if (!response.success) {
      throw new HrSafeException(
        "INTERNAL_ERROR",
        SAFE_MESSAGES.general,
        HttpStatus.INTERNAL_SERVER_ERROR,
        body.language,
      );
    }
    return response;
  }
}
