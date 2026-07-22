import { Module } from "@nestjs/common";
import type { HrDataSource } from "./contracts";
import { loadHrConfig, type HrConfig } from "./config";
import { HrAuthGuard } from "./auth/hr-auth.guard";
import type { HrOrchestrator } from "./ai/hr-orchestrator";
import { MockHrOrchestrator } from "./ai/mock-hr-orchestrator";
import { ModelHrOrchestrator } from "./ai/model-hr-orchestrator";
import { DeterministicLocalModelClient, OpenAiCompatibleModelClient } from "./ai/model-client";
import { MockHrDataSource } from "./data/mock-hr-data-source";
import { HrAiController } from "./hr-ai.controller";
import { HR_CONFIG, HR_DATA_SOURCE, HR_ORCHESTRATOR } from "./tokens";

@Module({
  controllers: [HrAiController],
  providers: [
    { provide: HR_CONFIG, useFactory: loadHrConfig },
    { provide: HR_DATA_SOURCE, useClass: MockHrDataSource },
    {
      provide: HR_ORCHESTRATOR,
      inject: [HR_CONFIG, HR_DATA_SOURCE],
      useFactory: (config: HrConfig, dataSource: HrDataSource): HrOrchestrator => {
        if (config.provider === "mock") return new MockHrOrchestrator(dataSource);
        if (config.provider === "local") {
          return new ModelHrOrchestrator(dataSource, new DeterministicLocalModelClient());
        }
        if (!config.liveModel) {
          throw new Error("Validated live model configuration was not available.");
        }
        return new ModelHrOrchestrator(
          dataSource,
          new OpenAiCompatibleModelClient(config.liveModel),
        );
      },
    },
    HrAuthGuard,
  ],
})
export class HrAiModule {}
