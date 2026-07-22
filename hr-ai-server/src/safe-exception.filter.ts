import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import type { ChatErrorCode, HrLanguage } from "./contracts";
import { HrSafeException, requestLanguage, SAFE_MESSAGES, type BilingualMessage } from "./safe-errors";

interface ErrorWriter {
  status(code: number): { json(body: unknown): void };
}

interface ErrorRequest {
  headers: Record<string, unknown>;
  body?: unknown;
}

interface ParserError {
  status?: unknown;
  type?: unknown;
  message?: unknown;
}

function details(exception: unknown): ParserError {
  return typeof exception === "object" && exception !== null ? exception : {};
}

function isMalformedJson(exception: unknown): boolean {
  if (!(exception instanceof HttpException) || exception.getStatus() !== HttpStatus.BAD_REQUEST) {
    return false;
  }
  return (
    exception.message === "Unexpected end of JSON input" ||
    exception.message.includes("in JSON at position") ||
    exception.message.includes("in JSON at line")
  );
}

function genericError(status: number): { code: ChatErrorCode; message: BilingualMessage } {
  if (status === HttpStatus.BAD_REQUEST) return { code: "VALIDATION_ERROR", message: SAFE_MESSAGES.validation };
  if (status === HttpStatus.NOT_FOUND) return { code: "INTERNAL_ERROR", message: SAFE_MESSAGES.notFound };
  if (status === HttpStatus.REQUEST_TIMEOUT) return { code: "INTERNAL_ERROR", message: SAFE_MESSAGES.timeout };
  if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
    return { code: "VALIDATION_ERROR", message: SAFE_MESSAGES.tooLarge };
  }
  return { code: "INTERNAL_ERROR", message: SAFE_MESSAGES.general };
}

@Catch()
export class HrSafeExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<ErrorWriter>();
    const request = http.getRequest<ErrorRequest>();
    let language: HrLanguage = requestLanguage(request.headers, request.body);
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let safe = genericError(status);

    if (exception instanceof HrSafeException) {
      status = exception.getStatus();
      language = exception.language;
      safe = { code: exception.code, message: exception.safeMessage };
    } else {
      const parser = details(exception);
      if (parser.type === "entity.parse.failed" || isMalformedJson(exception)) {
        status = HttpStatus.BAD_REQUEST;
        safe = { code: "VALIDATION_ERROR", message: SAFE_MESSAGES.malformed };
      } else if (parser.type === "entity.too.large") {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        safe = genericError(status);
      } else if (exception instanceof HttpException) {
        status = exception.getStatus();
        safe = genericError(status);
      } else if (typeof parser.status === "number") {
        status = parser.status;
        safe = genericError(status);
      }
    }

    response.status(status).json({
      success: false,
      message: safe.message[language],
      code: safe.code,
    });
  }
}
