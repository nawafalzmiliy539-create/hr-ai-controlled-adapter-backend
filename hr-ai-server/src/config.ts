export const HR_MAX_MESSAGE_LENGTH = 4_000;
export const HR_JSON_BODY_LIMIT = "16kb";
export const HR_REQUEST_TIMEOUT_MS = 15_000;

export type HrProvider = "mock" | "local" | "live";

export interface HrLiveModelConfig {
  apiUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface HrConfig {
  provider: HrProvider;
  useMockData: true;
  port: number;
  jwtSecret: string;
  liveModel?: HrLiveModelConfig;
}

export class HrConfigurationError extends Error {}

function readProvider(value: string | undefined): HrProvider {
  const provider = (value ?? "mock").trim().toLowerCase();
  if (provider === "mock" || provider === "local" || provider === "live") {
    return provider;
  }
  throw new HrConfigurationError(
    "HR AI configuration error: HR_AI_PROVIDER must be mock, local, or live.",
  );
}

function readLiveModelConfig(environment: NodeJS.ProcessEnv): HrLiveModelConfig {
  const apiUrl = (environment.HR_MODEL_API_URL ?? "").trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(apiUrl);
  } catch {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_MODEL_API_URL must be a valid URL in live mode.",
    );
  }

  const localHttp = parsedUrl.protocol === "http:" &&
    (parsedUrl.hostname === "127.0.0.1" || parsedUrl.hostname === "localhost");
  if (parsedUrl.protocol !== "https:" && !localHttp) {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_MODEL_API_URL must use HTTPS unless it targets localhost.",
    );
  }

  const apiKey = (environment.HR_MODEL_API_KEY ?? "").trim();
  if (apiKey.length < 8) {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_MODEL_API_KEY is required in live mode.",
    );
  }

  const model = (environment.HR_MODEL_NAME ?? "").trim();
  if (!model || model.length > 200) {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_MODEL_NAME is required in live mode.",
    );
  }

  const timeoutMs = Number(environment.HR_MODEL_TIMEOUT_MS ?? 10_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > HR_REQUEST_TIMEOUT_MS) {
    throw new HrConfigurationError(
      `HR AI configuration error: HR_MODEL_TIMEOUT_MS must be between 500 and ${HR_REQUEST_TIMEOUT_MS}.`,
    );
  }

  return { apiUrl: parsedUrl.toString(), apiKey, model, timeoutMs };
}

export function loadHrConfig(environment: NodeJS.ProcessEnv = process.env): HrConfig {
  const provider = readProvider(environment.HR_AI_PROVIDER);

  if ((environment.HR_USE_MOCK_DATA ?? "true").trim().toLowerCase() !== "true") {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_USE_MOCK_DATA must remain true.",
    );
  }

  const jwtSecret = (environment.HR_JWT_SECRET ?? "").trim();
  if (jwtSecret.length < 32) {
    throw new HrConfigurationError(
      "HR AI configuration error: HR_JWT_SECRET must be provided and contain at least 32 characters.",
    );
  }

  const port = Number(environment.HR_PORT ?? 3200);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new HrConfigurationError("HR AI configuration error: HR_PORT must be a valid port number.");
  }

  const common = { provider, useMockData: true as const, port, jwtSecret };
  return provider === "live"
    ? { ...common, liveModel: readLiveModelConfig(environment) }
    : common;
}
