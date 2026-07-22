import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { HrRequestContext } from "../contracts";
import type { HrConfig } from "../config";
import { HR_CONFIG } from "../tokens";
import { HrSafeException, requestLanguage, SAFE_MESSAGES } from "../safe-errors";

export interface AuthenticatedHrRequest {
  headers: Record<string, unknown>;
  body?: unknown;
  hrContext?: HrRequestContext;
}

interface JwtPayload {
  sub?: unknown;
  companyId?: unknown;
  permissions?: unknown;
  exp?: unknown;
  iss?: unknown;
  aud?: unknown;
}

function decodeJsonPart(value: string): unknown {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

function verifyJwt(token: string, secret: string): JwtPayload | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;

  try {
    const header = decodeJsonPart(parts[0]) as { alg?: unknown; typ?: unknown };
    if (header.alg !== "HS256" || header.typ !== "JWT") return undefined;
    const expected = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
    const supplied = Buffer.from(parts[2], "base64url");
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return undefined;
    const payload = decodeJsonPart(parts[1]) as JwtPayload;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.companyId !== "string" ||
      !Array.isArray(payload.permissions) ||
      !payload.permissions.every((permission) => typeof permission === "string") ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000) ||
      payload.iss !== "hr-ai-local" ||
      payload.aud !== "hr-ai"
    ) {
      return undefined;
    }
    return payload;
  } catch {
    return undefined;
  }
}

@Injectable()
export class HrAuthGuard implements CanActivate {
  constructor(@Inject(HR_CONFIG) private readonly config: HrConfig) {}

  canActivate(executionContext: ExecutionContext): boolean {
    const request = executionContext.switchToHttp().getRequest<AuthenticatedHrRequest>();
    const language = requestLanguage(request.headers, request.body);
    const authorization = request.headers.authorization;
    const token =
      typeof authorization === "string" && authorization.startsWith("Bearer ")
        ? authorization.slice("Bearer ".length).trim()
        : "";
    const payload = token ? verifyJwt(token, this.config.jwtSecret) : undefined;

    if (!payload) {
      throw new HrSafeException("INTERNAL_ERROR", SAFE_MESSAGES.unauthorized, HttpStatus.UNAUTHORIZED, language);
    }

    const permissions = payload.permissions as string[];
    if (!permissions.includes("hr:insights:read")) {
      throw new HrSafeException("INTERNAL_ERROR", SAFE_MESSAGES.forbidden, HttpStatus.FORBIDDEN, language);
    }

    request.hrContext = {
      subject: payload.sub as string,
      companyId: payload.companyId as string,
      permissions,
    };
    return true;
  }
}
