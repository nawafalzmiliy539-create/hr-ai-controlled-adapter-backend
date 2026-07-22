import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { HrConfigurationError, HR_JSON_BODY_LIMIT, HR_REQUEST_TIMEOUT_MS, loadHrConfig } from "./config";
import { HrAiModule } from "./hr-ai.module";
import { HrSafeExceptionFilter } from "./safe-exception.filter";

export async function bootstrap(): Promise<NestExpressApplication> {
  const config = loadHrConfig();
  const app = await NestFactory.create<NestExpressApplication>(HrAiModule, { bodyParser: false });
  app.useBodyParser("json", { limit: HR_JSON_BODY_LIMIT });
  app.useGlobalFilters(new HrSafeExceptionFilter());
  app.disable("x-powered-by");
  app.enableCors({
    origin: [
      "http://127.0.0.1:3000",
      "http://localhost:3000",
      "http://127.0.0.1:5173",
      "http://localhost:5173",
      "http://127.0.0.1:5174",
      "http://localhost:5174",
    ],
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept-Language"],
  });

  const server = await app.listen(config.port, "127.0.0.1");
  server.requestTimeout = HR_REQUEST_TIMEOUT_MS;
  server.headersTimeout = HR_REQUEST_TIMEOUT_MS + 1_000;
  server.setTimeout(HR_REQUEST_TIMEOUT_MS);
  console.log(`Standalone HR AI server running at http://127.0.0.1:${config.port}`);
  console.log(
    `HR AI runtime safety: provider=${config.provider}, mockData=true, requestTimeoutMs=${HR_REQUEST_TIMEOUT_MS}`,
  );
  return app;
}

if (require.main === module) {
  bootstrap().catch((error: unknown) => {
    console.error(
      error instanceof HrConfigurationError
        ? error.message
        : "Failed to start standalone HR AI server safely.",
    );
    process.exit(1);
  });
}
